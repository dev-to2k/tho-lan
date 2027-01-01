// Phần cộng thêm cho đàn cá của game (src/world/flock.ts): lượn tránh đá và trôi theo dòng chảy.
// Luật bơi theo đàn và né thợ lặn vẫn ở Flock. Gọi apply() ngay sau flock.update(); không sửa gì trong Flock.

const TURN = 6; // quay gắt nhất khi tránh đá, radian/s
const UPSTREAM_TURN = 2.5;

export class SchoolForces {
  /** obstacles: [{ center: { x, y, z }, radius }], đúng dạng game đang dùng. flow: Flow của src/flow.js. */
  constructor({ obstacles = [], flow = null } = {}) {
    this.flow = flow;
    this.water = [0, 0, 0];
    this.setObstacles(obstacles);
  }

  setObstacles(list) {
    this.rocks = new Float32Array(list.flatMap(({ center: c, radius }) => [c.x, c.y, c.z, radius]));
  }

  apply(flock, time, dt) {
    if (dt <= 0 || (!this.rocks.length && !this.flow)) return;
    const step = Math.min(dt, 0.05); // cùng giới hạn với Flock
    for (let i = 0; i < flock.spec.count; i++) {
      if (this.flow) this.drift(flock, i, time, step);
      if (this.rocks.length) this.avoid(flock, i, step);
    }
  }

  /** Nước mang cá đi; cá ở yên một chỗ thì quay đầu ngược dòng và bơi vừa đủ để không bị cuốn. */
  drift({ position: p, velocity: v, bend, beat, spec }, i, time, dt) {
    const a = i * 3, w = this.flow.flowAt(p[a], p[a + 1], p[a + 2], time, this.water), [cx, cz] = this.flow.current;
    for (let k = 0; k < 3; k++) p[a + k] += w[k] * dt;
    const current = Math.hypot(cx, cz), speed = Math.hypot(v[a], v[a + 2]);
    if (current < 1e-3 || speed < 1e-4) return;
    const hold = Math.min(1, current / spec.speed) * (1 - spec.align);
    const off = Math.atan2(v[a] * cz - v[a + 2] * cx, -(v[a] * cx + v[a + 2] * cz)); // góc lệch so với hướng ngược dòng
    const most = UPSTREAM_TURN * hold * dt;
    turn(v, bend, a, Math.min(most, Math.max(-most, off * dt * 4)), dt);
    const against = -(v[a] * cx + v[a + 2] * cz) / speed, extra = Math.max(0, against - speed * 0.7);
    p[a] += v[a] / speed * extra * dt;
    p[a + 2] += v[a + 2] / speed * extra * dt;
    beat[i] += extra / spec.length * 3 * dt; // gắng sức thì quẫy nhanh, cùng tỉ lệ với Flock
  }

  avoid({ position: p, velocity: v, bend, spec }, i, dt) {
    const { rocks } = this, a = i * 3, speed = Math.hypot(v[a], v[a + 2]) || 1e-4, hx = v[a] / speed, hz = v[a + 2] / speed;
    const body = spec.length * 0.5, clear = body + 0.25, look = 0.5 + speed * 1.3;
    let urgent = 0, angle = 0;
    for (let k = 0; k < rocks.length; k += 4) {
      const dx = rocks[k] - p[a], dy = rocks[k + 1] - p[a + 1], dz = rocks[k + 2] - p[a + 2], R = rocks[k + 3] + clear;
      const wide = R * R - dy * dy; // lát cắt của tảng đá ở đúng độ sâu con cá
      if (wide <= 0) continue;
      const ring = Math.sqrt(wide), away = Math.hypot(dx, dz);
      if (away > ring + look) continue;
      const ahead = dx * hx + dz * hz, side = dx * hz - dz * hx; // side > 0: đá nằm phía góc tăng
      const facing = Math.atan2(Math.abs(side), ahead);
      const need = (away > ring ? Math.asin(ring / away) : Math.PI / 2 + 0.3) - facing; // quay bao nhiêu thì vừa lướt qua mép
      const near = 1 - Math.max(0, away - ring) / look;
      if (need > 0 && near > urgent) { urgent = near; angle = side > 0 ? -need : need; }
    }
    if (urgent > 0) {
      const most = TURN * (0.25 + 0.75 * urgent) * dt;
      turn(v, bend, a, Math.min(most, Math.max(-most, angle)), dt);
    }
    // Chốt chặn cuối: bị dồn hay bị nước đẩy vào thì đặt lại ở mặt đá. Hai lượt cho khe giữa hai tảng.
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < rocks.length; k += 4) {
      const dx = p[a] - rocks[k], dy = p[a + 1] - rocks[k + 1], dz = p[a + 2] - rocks[k + 2], R = rocks[k + 3] + body;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= R * R || d2 === 0) continue;
      const out = R / Math.sqrt(d2);
      p[a] = rocks[k] + dx * out; p[a + 1] = rocks[k + 1] + dy * out; p[a + 2] = rocks[k + 2] + dz * out;
    }
  }
}

/** Quay hướng bơi một góc quanh trục đứng (góc tính bằng atan2(vx, vz) như Flock), thân uốn theo. */
function turn(v, bend, a, angle, dt) {
  const c = Math.cos(angle), s = Math.sin(angle), x = v[a], z = v[a + 2];
  v[a] = x * c + z * s;
  v[a + 2] = z * c - x * s;
  bend[a / 3] += Math.min(1, Math.max(-1, angle / dt / 3)) * Math.min(1, dt * 6);
}
