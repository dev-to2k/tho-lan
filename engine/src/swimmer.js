// Người bơi: quán tính, sức cản nước, trượt dọc đá, camera thứ nhất và thứ ba.
// `position` là vị trí mắt. `body` đặt tại mắt, mặt hướng -Z của chính nó (model glTF quay mặt +Z thì xoay con 180 độ).
import { Node } from './scene.js';
import { clamp, damp, lerp, quat, smoothstep, vec3 } from './math.js';

const PUSH = 3; // tốc độ bắt kịp vận tốc mong muốn khi đang đạp (1/giây)
const GLIDE = 1.3; // lướt dần rồi dừng khi thả phím
const MAX_PITCH = 1.5;
const VIEW_TIME = 0.4; // giây chuyển góc nhìn
const BACK = 2.7, RAISE = 0.45, CAMERA_RADIUS = 0.15; // góc thứ ba: lùi, nâng, cỡ quả cầu dò đá

const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const newHit = () => ({ distance: 0, point: new Float32Array(3), normal: new Float32Array(3), mesh: null, instance: -1 });

export class Swimmer {
  constructor({
    camera, input, world = null, body = new Node('swimmer'),
    swimSpeed = 1.4, sprintMult = 1.6, sneakSpeed = 0.6, radius = 0.3, maxY = 0.15, view = 'first',
  }) {
    Object.assign(this, { camera, input, world, body, swimSpeed, sprintMult, sneakSpeed, radius, maxY, view });
    this.canSprint = true; // tắt khi ngất
    this.bob = 1; // mức nhún, 0 cho người dễ chóng mặt
    this.position = new Float64Array(camera.position);
    this.velocity = new Float64Array(3); // m/s
    this.speed = 0;
    this.depth = Math.max(0, -this.position[1]);
    this.effort = 0; // 0..1, độ gắng sức cho tiếng thở
    const f = vec3.transformQuat([0, 0, 0], [0, 0, -1], camera.rotation);
    this.yaw = Math.atan2(-f[0], -f[2]);
    this.pitch = Math.asin(clamp(f[1], -1, 1));
    this._phase = 0;
    this._kick = 0;
    this._blend = view === 'third' ? 1 : 0;
    this._room = Infinity; // camera lùi được bao xa trước khi vướng đá
    this._bodyYaw = this.yaw; this._bodyPitch = 0; this._bodyRoll = 0;
    this._target = new Float64Array(3);
    this._step = new Float64Array(3);
    this._before = new Float64Array(3);
    this._pushed = new Float64Array(3);
    this._dir = new Float64Array(3);
    this._hit = newHit();
    this._place(0);
  }

  update(dt) {
    if (!(dt > 0)) return;
    const { input, velocity: v } = this;
    const look = input.look;
    this.yaw -= look[0];
    this.pitch = clamp(this.pitch - look[1], -MAX_PITCH, MAX_PITCH);

    // Hướng muốn bơi: tới lui theo hướng nhìn, ngang và lên xuống theo trục ngang, trục đứng
    const [mx, my, mz] = input.move, t = this._target;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch);
    vec3.set(t, cy * mx + sy * cp * mz, my - Math.sin(this.pitch) * mz, -sy * mx + cy * cp * mz);
    const want = vec3.length(t), moving = want > 0.01;
    const sprint = moving && input.sprint && !input.sneak && this.canSprint;
    const top = input.sneak ? Math.min(this.sneakSpeed, this.swimSpeed) : this.swimSpeed * (sprint ? this.sprintMult : 1);
    vec3.scale(t, t, moving ? top / Math.max(1, want) : 0);

    // Nghiệm đúng của dv/dt = k (đích - v), nên quãng đường không phụ thuộc số khung hình
    const k = moving ? PUSH : GLIDE, keep = Math.exp(-k * dt), slip = (1 - keep) / k;
    for (let i = 0; i < 3; i++) {
      const extra = v[i] - t[i];
      this._step[i] = t[i] * dt + extra * slip;
      v[i] = t[i] + extra * keep;
    }
    this._move();

    this.speed = vec3.length(v);
    this.depth = Math.max(0, -this.position[1]);
    const effort = !moving ? 0.1 : sprint ? 1 : input.sneak ? 0.25 : 0.5;
    this.effort = damp(this.effort, effort, effort > this.effort ? 0.8 : 0.25, dt); // mệt nhanh, hồi chậm
    this._kick = damp(this._kick, moving ? clamp(this.speed / 1.4, 0, 1.5) : 0, 3, dt);
    this._phase = (this._phase + dt * (1.5 + 3.2 * this.speed)) % (Math.PI * 2);
    this._place(dt);
  }

  /** Đi hết quãng `_step`, chia nhỏ để không bước nào dài quá nửa bán kính, chạm đá thì trượt. */
  _move() {
    const p = this.position, v = this.velocity, d = this._step, before = this._before, pushed = this._pushed;
    const parts = Math.max(1, Math.ceil(vec3.length(d) / (this.radius * 0.5)));
    for (let n = 0; n < parts; n++) {
      vec3.copy(before, p);
      vec3.addScaled(p, p, d, 1 / parts);
      let clear = false;
      // Đá đẩy lên, mặt nước chặn xuống: lặp vài lần để cả hai cùng thỏa
      for (let i = 0; i < 6 && !clear; i++) {
        vec3.copy(pushed, p);
        const touched = this.world?.resolveSphere(p, this.radius) ?? false;
        if (touched) {
          vec3.sub(pushed, p, pushed);
          this._removeInto(v, pushed);
          this._removeInto(d, pushed);
        }
        clear = !touched;
        if (p[1] > this.maxY) {
          p[1] = this.maxY;
          v[1] = Math.min(0, v[1]);
          d[1] = Math.min(0, d[1]);
        }
      }
      // Chốt an toàn: không bao giờ để tâm băng qua một mặt đá
      vec3.sub(pushed, p, before);
      const moved = vec3.length(pushed);
      if (moved > 0 && this.world?.raycast(before, pushed, moved, this._hit)) {
        vec3.copy(p, before);
        vec3.set(v, 0, 0, 0);
        return;
      }
    }
  }

  /** Bỏ phần vector đâm vào mặt có hướng đẩy ra là `push`, giữ phần trượt dọc. */
  _removeInto(a, push) {
    const into = vec3.dot(a, push);
    if (into < 0) vec3.addScaled(a, a, push, -into / vec3.dot(push, push));
  }

  _place(dt) {
    const { camera, body, position: p, velocity: v } = this;
    const go = dt / VIEW_TIME;
    this._blend = clamp(this._blend + (this.view === 'third' ? go : -go), 0, 1);
    const third = smoothstep(0, 1, this._blend);

    const kick = this.bob * (0.03 * this._kick * Math.sin(this._phase) + 0.008 * Math.sin(this._phase * 0.5) * (1 - third));
    quat.fromYawPitchRoll(camera.rotation, this.yaw, this.pitch);
    vec3.set(camera.position, p[0], p[1] + kick * (1 - third), p[2]);

    let away = 0;
    if (third > 0) {
      // Từ mắt lùi ra sau và lên trên; đang dưới nước thì camera không ló lên mặt nước
      const cp = Math.cos(this.pitch), d = this._dir;
      const y = Math.min(p[1] - Math.sin(this.pitch) * BACK + RAISE, Math.max(p[1], -0.25));
      vec3.set(d, Math.sin(this.yaw) * cp * BACK, y - p[1], Math.cos(this.yaw) * cp * BACK);
      const full = vec3.length(d);
      if (full > 1e-6) {
        const hit = this.world?.sphereCast(p, d, CAMERA_RADIUS, full, this._hit);
        const free = hit ? hit.distance : full;
        // Vướng đá thì rút vào ngay, hết vướng thì lùi ra từ từ
        this._room = free < this._room ? free : Math.min(free, damp(this._room, full, 4, dt));
        away = Math.min(full * third, this._room);
        vec3.addScaled(camera.position, camera.position, d, away / full);
      }
    } else this._room = Infinity;

    // Thân xoay theo hướng bơi, nghiêng nhẹ khi rẽ, đứng yên thì nằm ngang lại
    const flat = Math.hypot(v[0], v[2]);
    const turn = flat > 0.15 ? angleDelta(this._bodyYaw, Math.atan2(-v[0], -v[2])) : 0;
    const ease = 1 - Math.exp(-5 * dt);
    this._bodyYaw += turn * ease;
    this._bodyPitch = lerp(this._bodyPitch, this.speed > 0.15 ? Math.atan2(v[1], flat) : 0, ease);
    this._bodyRoll = lerp(this._bodyRoll, clamp(turn, -0.6, 0.6), ease);
    quat.fromYawPitchRoll(body.rotation, this._bodyYaw, this._bodyPitch, this._bodyRoll);
    vec3.set(body.position, p[0], p[1] + kick, p[2]);
    body.visible = away > 0.7; // camera sát quá thì ẩn, khỏi nhìn thấy bên trong đầu
  }
}
