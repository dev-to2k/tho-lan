// Phát clip chuyển động và tính ma trận khớp xương.
import { clamp, mat4, quat, smoothstep } from './math.js';

const keyA = new Float32Array(4), keyB = new Float32Array(4);
const poseA = new Float32Array(4), poseB = new Float32Array(4);

/** Giá trị của track tại `time`, ghi vào out. Ngoài khoảng khóa thì giữ khóa đầu/cuối. */
export function sampleTrack(out, track, time) {
  const { times, values, interpolation, path } = track;
  const size = path === 'rotation' ? 4 : 3;
  const cubic = interpolation === 'CUBICSPLINE'; // mỗi khóa: tiếp tuyến vào, giá trị, tiếp tuyến ra
  const stride = cubic ? size * 3 : size;
  const first = cubic ? size : 0;
  const last = times.length - 1;

  // Tìm khóa k sao cho times[k] <= time < times[k + 1].
  let k = 0, hi = last;
  while (k < hi) {
    const mid = (k + hi + 1) >> 1;
    if (times[mid] <= time) k = mid; else hi = mid - 1;
  }
  const a = k * stride + first;
  if (k === last || time <= times[k] || interpolation === 'STEP') {
    for (let i = 0; i < size; i++) out[i] = values[a + i];
    return out;
  }

  const b = a + stride;
  const span = times[k + 1] - times[k];
  const t = (time - times[k]) / span;
  if (cubic) {
    const t2 = t * t, t3 = t2 * t;
    const h0 = 2 * t3 - 3 * t2 + 1, h1 = (t3 - 2 * t2 + t) * span, h2 = 3 * t2 - 2 * t3, h3 = (t3 - t2) * span;
    for (let i = 0; i < size; i++) {
      out[i] = h0 * values[a + i] + h1 * values[a + size + i] + h2 * values[b + i] + h3 * values[b - size + i];
    }
    if (size === 4) quat.normalize(out, out);
  } else if (size === 4) {
    for (let i = 0; i < 4; i++) { keyA[i] = values[a + i]; keyB[i] = values[b + i]; }
    quat.slerp(out, keyA, keyB, t);
  } else {
    for (let i = 0; i < 3; i++) out[i] = values[a + i] + (values[b + i] - values[a + i]) * t;
  }
  return out;
}

/** Một lượt phát. tracks xếp theo thứ tự animator.props, null nếu clip không động tới. */
const makeState = () => ({ name: '', tracks: null, duration: 0, time: 0, speed: 1, loop: true, ended: false });

/** Tiến thời gian. Trả true đúng một lần khi clip không lặp chạy hết. */
function advance(s, dt) {
  if (!s.tracks || s.ended) return false;
  s.time += dt * s.speed;
  if (s.loop) {
    s.time = s.duration > 0 ? s.time % s.duration : 0;
    if (s.time < 0) s.time += s.duration;
    return false;
  }
  s.ended = s.speed < 0 ? s.time <= 0 : s.time >= s.duration;
  s.time = clamp(s.time, 0, s.duration);
  return s.ended;
}

/**
 * Phát clip cho cây node. Tìm node theo tên nên dùng được clip của file khác có cùng tên xương.
 * Gọi update(dt) trước khi updateWorld(). Chỉ ghi vào node mà clip đang phát (hoặc đang mờ dần) có động tới.
 */
export class Animator {
  constructor(root, clips) {
    this.onEnd = null; // (tên clip) => {}, gọi khi clip loop: false chạy hết
    this.started = false;
    this.fade = 0;
    this.fadeTime = 0;
    this.current = makeState();
    this.previous = makeState();
    this.blending = false; // còn đang chuyển từ tư thế cũ
    this.fromSnapshot = false; // tư thế cũ là ảnh chụp thay vì clip đang chạy

    const nodes = new Map();
    root.traverse((n) => { if (!nodes.has(n.name)) nodes.set(n.name, n); });
    const indexOf = new Map();
    this.props = []; // mọi thuộc tính mà ít nhất một clip động tới
    const bound = clips.map((clip) => clip.tracks.map((track) => {
      const node = nodes.get(track.node);
      if (!node) return -1;
      const key = `${track.path} ${track.node}`;
      if (!indexOf.has(key)) {
        indexOf.set(key, this.props.length);
        this.props.push({
          node, path: track.path, size: node[track.path].length,
          rest: Float32Array.from(node[track.path]), snapshot: Float32Array.from(node[track.path]),
        });
      }
      return indexOf.get(key);
    }));
    this.clips = new Map();
    clips.forEach((clip, c) => {
      const tracks = new Array(this.props.length).fill(null);
      clip.tracks.forEach((track, i) => { if (bound[c][i] >= 0) tracks[bound[c][i]] = track; });
      if (!this.clips.has(clip.name)) this.clips.set(clip.name, { duration: clip.duration, tracks });
    });
  }

  /** Tên clip đang phát, '' nếu không có. */
  get playing() { return this.current.name; }

  /**
   * Phát clip, hòa từ tư thế hiện tại trong `fade` giây. speed âm thì phát ngược.
   * Lần phát đầu tiên vào thẳng clip, để nhân vật vừa hiện ra không lộ tư thế dang tay.
   * Gọi lại với clip đang chạy thì chỉ đổi loop và speed, không phát lại từ đầu (gọi mỗi khung hình cũng được).
   */
  play(name, { fade = 0.25, loop = true, speed = 1 } = {}) {
    const clip = this.clips.get(name);
    if (!clip) throw new Error(`Không có clip "${name}". Đang có: ${[...this.clips.keys()].join(', ')}`);
    if (this.current.name !== name || this.current.ended) {
      const s = this.#begin(this.started ? fade : 0);
      this.started = true;
      s.name = name;
      s.tracks = clip.tracks;
      s.duration = clip.duration;
      s.time = speed < 0 ? clip.duration : 0;
    }
    this.current.loop = loop;
    this.current.speed = speed;
  }

  /** Dừng và về tư thế gốc. Có fade thì về dần trong các lần update() sau. */
  stop({ fade = 0 } = {}) {
    if (!this.current.tracks) return;
    const s = this.#begin(fade);
    s.name = '';
    s.tracks = null;
    if (!(fade > 0)) this.#apply();
  }

  /** Đẩy clip hiện tại thành clip cũ, trả chỗ trống cho clip mới. */
  #begin(fade) {
    if (this.blending) {
      // Ngắt giữa lúc đang hòa: hòa tiếp từ đúng tư thế đang thấy để khỏi giật.
      for (const p of this.props) p.snapshot.set(p.node[p.path]);
      this.fromSnapshot = true;
    } else {
      const old = this.previous;
      this.previous = this.current;
      this.current = old;
      this.fromSnapshot = false;
    }
    this.blending = true;
    this.fade = fade;
    this.fadeTime = 0;
    this.current.ended = false;
    return this.current;
  }

  update(dt) {
    if (!this.current.tracks && !this.blending) return;
    const ended = advance(this.current, dt);
    if (this.blending) {
      this.fadeTime += dt;
      if (!this.fromSnapshot) advance(this.previous, dt);
    }
    this.#apply();
    if (ended) this.onEnd?.(this.current.name); // gọi sau cùng để bên trong được phép play()
  }

  #apply() {
    const { current, previous, blending, fromSnapshot, props } = this;
    const t = !blending ? 1 : this.fade > 0 ? smoothstep(0, this.fade, this.fadeTime) : 1;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const track = current.tracks ? current.tracks[i] : null;
      const oldTrack = blending && !fromSnapshot && previous.tracks ? previous.tracks[i] : null;
      if (!track && !oldTrack && !(blending && fromSnapshot)) continue;

      const target = p.node[p.path];
      const to = track ? sampleTrack(poseB, track, current.time) : p.rest;
      if (t >= 1) {
        for (let k = 0; k < p.size; k++) target[k] = to[k];
        continue;
      }
      const from = fromSnapshot ? p.snapshot : oldTrack ? sampleTrack(poseA, oldTrack, previous.time) : p.rest;
      if (p.size === 4) quat.slerp(target, from, to, t);
      else for (let k = 0; k < 3; k++) target[k] = from[k] + (to[k] - from[k]) * t;
    }
    if (t >= 1) this.blending = false;
  }
}

const inverseWorld = mat4.create(), toMesh = mat4.create();

/**
 * Ma trận khớp để tính skin trong shader: inverse(mesh.world) * joint.world * inverseBind.
 * Gọi sau updateWorld(). `out` cần 16 số mỗi khớp.
 */
export function updateSkinMatrices(mesh, out) {
  const { joints, inverseBind: b } = mesh.skin;
  if (!mat4.invert(inverseWorld, mesh.world)) return out; // mesh bị scale về 0, không nhìn thấy
  for (let j = 0; j < joints.length; j++) {
    const m = mat4.multiply(toMesh, inverseWorld, joints[j].world);
    for (let c = j * 16, end = c + 16; c < end; c += 4) {
      const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
      for (let r = 0; r < 4; r++) out[c + r] = m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12] * w;
    }
  }
  return out;
}
