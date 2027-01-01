// Nước chuyển động: dòng chảy đều, xoáy trôi theo dòng, sóng lừng. Kèm độ uốn của rong và san hô mềm. Không import three.js.
// Chung công thức với engine riêng (studio/engine-flow/src/flow.js); `glsl` mang đúng công thức này sang card đồ họa.
//
// Mọi chuyển động là tổng các sóng hình sin. Nhờ vậy độ uốn của rong (một lò xo có cản, bị nước đẩy) có nghiệm
// viết thẳng ra được: mỗi sóng chỉ đổi biên độ và trễ pha. Không phải lưu trạng thái cho từng cây.
import type { ZoneId } from '../game/types'

export interface FlowZone {
  /** độ sâu đáy, mét */
  depth: number
  /** dòng chảy đều, m/s theo x và z */
  current: [number, number]
  /** sức xoáy so với dòng chảy */
  eddy: number
  /** sóng lừng: chu kỳ (giây), cao (mét), hướng (radian) */
  swells: [number, number, number][]
}

export interface Plant {
  /** cao mẫu, mét */
  length: number
  /** góc uốn tối đa ở ngọn, radian */
  bend: number
  /** tốc độ nước làm uốn 70% góc đó, m/s */
  yield: number
  /** nhịp lắc riêng, radian/giây: nhỏ là mềm và chậm */
  rate: number
  /** 1 là không lắc dư */
  damping: number
  /** ngọn đi sau gốc mấy giây */
  lag: number
  /** bụi nhiều lá mọc cạnh nhau: mỗi lá uốn từ gốc riêng thay vì cả cây xoay theo một thân */
  clump?: boolean
}

interface Mode {
  /** kx, kz, nhịp, pha */
  wave: number[]
  /** vx, vz, vy, số sóng (0 là xoáy) */
  speed: number[]
}

const G = 9.81, TAU = Math.PI * 2
const SPIN = [[9, 1.1], [5.5, -0.7], [3.4, 0.5], [2.1, -1.3]] // xoáy: bước sóng (m), góc lệch so với dòng chảy
const DIVER_REACH = 0.9, DIVER_PULL = 0.8, TELEPORT = 6

const FLOW_ZONES: Record<ZoneId, FlowZone> = {
  zone_reef: { depth: 12, current: [0.07, 0.035], eddy: 0.35, swells: [[8, 0.12, 0.35], [6.3, 0.07, -0.15]] },
  zone_fjord: { depth: 40, current: [0.05, -0.02], eddy: 0.3, swells: [[9, 0.1, 0.6], [7.1, 0.05, 0.2]] },
  zone_wall: { depth: 22, current: [0.1, 0.02], eddy: 0.35, swells: [[8, 0.1, 0.35], [6.3, 0.06, -0.15]] },
}

export const PLANTS = {
  grass: { length: 0.54, bend: 1.1, yield: 0.16, rate: 5, damping: 0.8, lag: 0.15, clump: true },
  kelp_short: { length: 1.5, bend: 1.1, yield: 0.15, rate: 2, damping: 0.75, lag: 0.45 },
  seaweed: { length: 0.26, bend: 0.8, yield: 0.18, rate: 4, damping: 0.7, lag: 0.1 },
  soft_coral: { length: 0.18, bend: 0.4, yield: 0.25, rate: 4, damping: 0.6, lag: 0.1 },
  sea_fan: { length: 0.75, bend: 0.22, yield: 0.25, rate: 6, damping: 0.5, lag: 0.05 },
  tube_sponge: { length: 0.45, bend: 0.1, yield: 0.3, rate: 8, damping: 0.5, lag: 0.03 },
} satisfies Record<string, Plant>

/** Số sóng của sóng biển chu kỳ T ở chỗ sâu H: giải w^2 = g k tanh(k H) bằng phép lặp Newton. */
function waveNumber(omega: number, H: number) {
  let k = Math.max(omega * omega / G, omega / Math.sqrt(G * H))
  for (let i = 0; i < 12; i++) {
    const th = Math.tanh(k * H)
    k -= (G * k * th - omega * omega) / (G * th + G * k * H * (1 - th * th))
  }
  return k
}

const float = (x: number) => { const s = String(+x.toPrecision(8)); return /[.e]/.test(s) ? s : `${s}.0` }
const vec = (v: number[]) => `vec4(${v.map(float).join(', ')})`

export class Flow {
  depth: number
  current: [number, number]
  modes: Mode[]
  glsl: string
  /** chỗ thợ lặn và vận tốc nước bị người kéo theo */
  diver = { position: [0, 0, 0], velocity: [0, 0, 0], seen: false }
  private eddies: number
  private slow: number
  private result = [0, 0, 0]

  constructor(zone: FlowZone) {
    const { depth, current: [cx, cz], eddy, swells } = zone, speed = Math.hypot(cx, cz), ahead = Math.atan2(cz, cx)
    this.depth = depth
    this.current = [cx, cz]
    // Mỗi sóng: [kx, kz, nhịp, pha] và [vx, vz, vy, k]. Xoáy chảy ngang hướng sóng nên không dồn nước vào một chỗ.
    const eddies: Mode[] = SPIN.map(([length, turn], i) => {
      const k = TAU / length, a = ahead + turn, kx = Math.cos(a) * k, kz = Math.sin(a) * k, v = speed * eddy * (1 - i * 0.15)
      return { wave: [kx, kz, kx * cx + kz * cz, i * 2.4], speed: [-Math.sin(a) * v, Math.cos(a) * v, 0, 0] }
    })
    const sea = (k: number, a: number, omega: number, height: number, phase: number): Mode => {
      const v = height * omega
      return { wave: [Math.cos(a) * k, Math.sin(a) * k, omega, phase], speed: [Math.cos(a) * v, Math.sin(a) * v, v, k] }
    }
    const swell = swells.map(([period, height, a], i) => sea(waveNumber(TAU / period, depth), a, TAU / period, height, i * 1.9))
    this.modes = [...eddies, ...swell]
    this.eddies = eddies.length
    this.slow = this.modes.length
    this.glsl = this.writeGlsl()
  }

  /** Vận tốc nước (m/s) tại một điểm. Không cấp phát: không đưa `out` thì trả mảng dùng chung, lần gọi sau sẽ ghi đè. */
  flowAt(x: number, y: number, z: number, time: number, out: number[] | Float32Array = this.result, o = 0) {
    const { modes, eddies, depth: H } = this, h = Math.min(0, Math.max(y, -H))
    let vx = this.current[0], vy = 0, vz = this.current[1]
    for (let i = 0; i < modes.length; i++) {
      const { wave: w, speed: s } = modes[i], a = w[0] * x + w[1] * z - w[2] * time + w[3]
      let across = Math.sin(a)
      if (i >= eddies) { // sóng biển: nước đi vòng, càng sâu vòng càng dẹt và nhỏ
        const k = s[3], top = Math.exp(k * h) / (1 - Math.exp(-2 * k * H)), low = Math.exp(-2 * k * (h + H))
        across *= top * (1 + low)
        vy -= s[2] * top * (1 - low) * Math.cos(a)
      }
      vx += s[0] * across
      vz += s[1] * across
    }
    const { position: p, velocity: v } = this.diver, dx = x - p[0], dy = y - p[1], dz = z - p[2]
    const wake = Math.exp(-(dx * dx + dy * dy + dz * dz) / (DIVER_REACH * DIVER_REACH))
    out[o] = vx + v[0] * wake
    out[o + 1] = vy + v[1] * wake
    out[o + 2] = vz + v[2] * wake
    return out
  }

  /** Gọi mỗi khung với chỗ thợ lặn: nước quanh người bị kéo theo, rong rẽ ra khi bơi qua. */
  setDiver(x: number, y: number, z: number, dt: number) {
    const { position: p, velocity: v, seen } = this.diver, next = [x, y, z], k = 1 - Math.exp(-4 * dt)
    const jump = !seen || Math.hypot(x - p[0], y - p[1], z - p[2]) > TELEPORT * Math.max(dt, 1 / 60)
    for (let i = 0; i < 3; i++) {
      const now = jump || dt <= 0 ? 0 : (next[i] - p[i]) / dt * DIVER_PULL
      v[i] = jump ? 0 : v[i] + (now - v[i]) * k
      p[i] = next[i]
    }
    this.diver.seen = true
  }

  /** Cây đáp lại từng sóng thế nào: [biên độ x cos trễ, biên độ x sin trễ] cho mỗi sóng, dùng làm uPlantGain. */
  plantGains(plant: Plant) {
    const g = new Float32Array(this.slow * 2)
    for (let i = 0; i < this.slow; i++) {
      const r = this.modes[i].wave[2] / plant.rate, re = 1 - r * r, im = 2 * plant.damping * r, size = re * re + im * im
      g[i * 2] = re / size
      g[i * 2 + 1] = im / size
    }
    return g
  }

  private writeGlsl() {
    const n = this.modes.length, list = (key: keyof Mode) => `vec4[${n}](${this.modes.map((m) => vec(m[key])).join(',\n  ')})`
    return /* glsl */ `
uniform vec3 uFlowDiver, uFlowWake; // chỗ thợ lặn và vận tốc nước bị người kéo theo
uniform float uPlantClump;          // 1: bụi gồm nhiều lá, mỗi lá uốn từ gốc riêng
uniform vec4 uPlant;                // dài, góc tối đa, tốc độ nước làm uốn, trễ ngọn
uniform vec2 uPlantGain[${this.slow}];
const vec4 FLOW_WAVE[${n}] = ${list('wave')};
const vec4 FLOW_SPEED[${n}] = ${list('speed')};
const vec2 FLOW_CURRENT = vec2(${this.current.map(float).join(', ')});
const float FLOW_DEPTH = ${float(this.depth)};
float flowWake(vec3 p) {
  vec3 d = p - uFlowDiver;
  return exp(-dot(d, d) * ${float(1 / DIVER_REACH ** 2)});
}
// Vận tốc nước (m/s), cùng công thức với Flow.flowAt
vec3 flowAt(vec3 p, float t) {
  vec3 v = vec3(FLOW_CURRENT.x, 0.0, FLOW_CURRENT.y);
  float h = clamp(p.y, -FLOW_DEPTH, 0.0);
  for (int i = 0; i < ${n}; i++) {
    vec4 w = FLOW_WAVE[i], s = FLOW_SPEED[i];
    float a = dot(w.xy, p.xz) - w.z * t + w.w, across = sin(a);
    if (i >= ${this.eddies}) {
      float top = exp(s.w * h) / (1.0 - exp(-2.0 * s.w * FLOW_DEPTH)), low = exp(-2.0 * s.w * (h + FLOW_DEPTH));
      across *= top * (1.0 + low);
      v.y -= s.z * top * (1.0 - low) * cos(a);
    }
    v.xz += s.xy * across;
  }
  return v + uFlowWake * flowWake(p);
}
// Uốn điểm p (và pháp tuyến n) của cây có gốc root, dùng trong không gian thế giới
void plantBend(inout vec3 p, inout vec3 n, vec3 root, float len, float time) {
  float up = max(p.y - root.y, 0.0), mid = root.y + len * 0.5, h = clamp(mid, -FLOW_DEPTH, 0.0);
  float t = time - uPlant.w * up / len - 0.4 * fract(root.x * 0.73 + root.z * 0.51);
  vec2 u = FLOW_CURRENT + uFlowWake.xz * flowWake(vec3(root.x, mid, root.z));
  for (int i = 0; i < ${this.slow}; i++) {
    vec4 w = FLOW_WAVE[i], s = FLOW_SPEED[i];
    float a = dot(w.xy, root.xz) - w.z * t + w.w, deep = 1.0;
    if (i >= ${this.eddies}) deep = exp(s.w * h) * (1.0 + exp(-2.0 * s.w * (h + FLOW_DEPTH))) / (1.0 - exp(-2.0 * s.w * FLOW_DEPTH));
    u += s.xy * (dot(uPlantGain[i], vec2(sin(a), cos(a))) * deep);
  }
  float size = max(length(u), 1e-5);
  vec2 d = u / size;
  float angle = max(uPlant.y * size / length(vec2(size, uPlant.z)), 1e-4);
  float a = angle * up / len, R = len / angle, c = cos(a), sn = sin(a), hs = sin(a * 0.5);
  vec2 r = p.xz - root.xz;
  float side = dot(r, d) * (1.0 - uPlantClump), nd = dot(n.xz, d);
  p = vec3(p.xz + d * (2.0 * hs * hs * (R - side)), root.y + min(p.y - root.y, 0.0) + sn * (R - side)).xzy;
  n.xz += d * (nd * (c - 1.0) + n.y * sn);
  n.y = n.y * c - nd * sn;
}`
  }
}

/** Dòng chảy của mỗi vùng lặn, dùng chung cho rong, cá và bong bóng */
export const flows: Record<ZoneId, Flow> = {
  zone_reef: new Flow(FLOW_ZONES.zone_reef),
  zone_fjord: new Flow(FLOW_ZONES.zone_fjord),
  zone_wall: new Flow(FLOW_ZONES.zone_wall),
}
