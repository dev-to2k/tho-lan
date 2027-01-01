// Bong bóng: nổi theo cỡ, nở ra khi lên cao, lượn xoắn, trôi theo dòng, vỡ ở mặt sóng. Tính thuần, không vẽ.
// `data` là [x, y, z, bán kính] liền nhau của `count` bong bóng đầu, đưa thẳng vào bộ đệm của engine hoặc three.js.
import { waveHeight } from './waves.js';

const G = 9.81, NU = 1.05e-6, SIGMA_RHO = 0.073 / 1025; // độ nhớt nước biển; sức căng bề mặt chia khối lượng riêng
const AIR = 10.06; // áp suất khí quyển tính bằng mét nước biển

/** Tốc độ nổi (m/s) theo bán kính (m). Công thức gộp của Park và cộng sự (2017), đúng từ bọt li ti tới chỏm cầu. */
export function riseSpeed(radius) {
  const d = 2 * radius;
  return 1 / Math.sqrt(144 * NU * NU / (G * G * d ** 4)
    + NU ** (4 / 3) / (0.14425 ** 2 * G ** (5 / 3) * d ** 3)
    + 1 / (2.14 * SIGMA_RHO / d + 0.505 * G * d));
}

export class BubblePhysics {
  /** flow: vật có flowAt (Flow). surface(x, z, time): độ cao mặt nước. onPop(x, y, z, r): lúc vỡ, để rung mặt nước hay phát tiếng. */
  constructor({ max = 400, flow, surface = waveHeight, random = Math.random, onPop } = {}) {
    Object.assign(this, { max, flow, surface, random, onPop });
    this.count = 0;
    this.data = new Float32Array(max * 4);
    this.state = new Float32Array(max * 4); // lượng khí r^3 x áp suất, pha, nhịp lượn, tuổi
    this.water = [0, 0, 0];
  }

  add(x, y, z, radius) {
    if (this.count >= this.max) return false;
    const i = this.count++ * 4;
    this.data.set([x, y, z, radius], i);
    this.state.set([radius ** 3 * (AIR - y), this.random() * 6.283, 25 + 12 * this.random(), 0], i);
    return true;
  }

  /** Một hơi thở: rất nhiều bọt nhỏ, vài bong bóng to. size: bán kính giữa (m). */
  emit(position, count = 12, { spread = 0.05, size = 0.0035 } = {}) {
    const normal = () => Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(6.283 * this.random());
    for (let i = 0; i < count; i++) {
      const r = Math.min(0.03, size * Math.exp(normal() * 0.75));
      if (!this.add(position[0] + normal() * spread, position[1] + normal() * spread * 0.6, position[2] + normal() * spread, r)) return;
    }
  }

  update(dt, time) {
    const { data: d, state: s, water } = this;
    for (let n = this.count - 1; n >= 0; n--) {
      const i = n * 4;
      this.flow.flowAt(d[i], d[i + 1], d[i + 2], time, water);
      // Từ cỡ 1 mm trở lên bong bóng lượn xoắn; càng to càng chậm nhịp, chỏm cầu lớn thì đi thẳng
      const r = d[i + 3], beat = s[i + 2] * Math.min(1, Math.sqrt(0.003 / r));
      const swirl = Math.min(0.006, r * 1.5) * (r > 0.0007 ? 1 : 0), a = s[i + 1], b = a + beat * dt;
      d[i] += water[0] * dt + swirl * (Math.cos(b) - Math.cos(a));
      d[i + 1] += (riseSpeed(r) * (1 - Math.exp(-12 * (s[i + 3] + dt / 2))) + water[1]) * dt;
      d[i + 2] += water[2] * dt + swirl * (Math.sin(b) - Math.sin(a));
      d[i + 3] = Math.cbrt(s[i] / (AIR - Math.min(d[i + 1], 0)));
      s[i + 1] = b % 6.283185307;
      s[i + 3] += dt;
      const top = this.surface(d[i], d[i + 2], time);
      if (d[i + 1] < top) continue;
      this.onPop?.(d[i], top, d[i + 2], d[i + 3]);
      const last = --this.count * 4; // lấy con cuối lấp vào chỗ trống
      d.copyWithin(i, last, last + 4);
      s.copyWithin(i, last, last + 4);
    }
  }
}
