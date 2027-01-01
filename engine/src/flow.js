// Nước chuyển động: dòng chảy đều, xoáy trôi theo dòng, sóng lừng và sóng mặt. Kèm độ uốn của rong và san hô mềm.
// Tính thuần, không dùng WebGL hay three.js. FLOW_GLSL mang đúng công thức này sang card đồ họa.
//
// Mọi chuyển động là tổng các sóng hình sin. Nhờ vậy độ uốn của rong (một lò xo có cản, bị nước đẩy) có nghiệm
// viết thẳng ra được: mỗi sóng chỉ đổi biên độ và trễ pha. Không phải lưu trạng thái cho từng cây.
import { WAVES } from './waves.js';

const G = 9.81, TAU = Math.PI * 2;
const SURFACE = 0.41582; // waveHeight dùng sóng đỉnh nhọn e^(sin - 1); đây là biên độ phần hình sin của nó
const SPIN = [[9, 1.1], [5.5, -0.7], [3.4, 0.5], [2.1, -1.3]]; // xoáy: bước sóng (m), góc lệch so với dòng chảy
const DIVER_REACH = 0.9, DIVER_PULL = 0.8, TELEPORT = 6;

/** current: dòng chảy đều (m/s, x và z). swells: sóng lừng [chu kỳ s, cao m, hướng radian]. depth: độ sâu đáy (m). */
export const FLOW_ZONES = {
  zone_reef: { depth: 12, current: [0.07, 0.035], eddy: 0.35, swells: [[8, 0.12, 0.35], [6.3, 0.07, -0.15]] },
  zone_fjord: { depth: 40, current: [0.05, -0.02], eddy: 0.3, swells: [[9, 0.1, 0.6], [7.1, 0.05, 0.2]] },
};

/**
 * length: cao mẫu (m). bend: góc uốn tối đa ở ngọn (radian). yield: tốc độ nước làm uốn 70% góc đó (m/s).
 * rate: nhịp lắc riêng (radian/s), nhỏ là mềm và chậm. damping: 1 là không lắc dư. lag: ngọn đi sau gốc mấy giây.
 * clump: bụi nhiều lá mọc cạnh nhau, mỗi lá uốn từ gốc riêng; không có thì cả cây xoay theo một thân.
 */
export const PLANTS = {
  grass: { length: 0.45, bend: 1.1, yield: 0.16, rate: 5, damping: 0.8, lag: 0.15, clump: true },
  weed: { length: 0.3, bend: 0.9, yield: 0.18, rate: 3.5, damping: 0.7, lag: 0.2 },
  kelp: { length: 2.2, bend: 1.2, yield: 0.15, rate: 1.7, damping: 0.75, lag: 0.55 },
  softCoral: { length: 0.3, bend: 0.4, yield: 0.25, rate: 4, damping: 0.6, lag: 0.12 },
  seaFan: { length: 0.75, bend: 0.22, yield: 0.25, rate: 6, damping: 0.5, lag: 0.05 },
};

/** Số sóng của sóng biển chu kỳ T ở chỗ sâu H: giải w^2 = g k tanh(k H) bằng phép lặp Newton. */
function waveNumber(omega, H) {
  let k = Math.max(omega * omega / G, omega / Math.sqrt(G * H));
  for (let i = 0; i < 12; i++) {
    const th = Math.tanh(k * H);
    k -= (G * k * th - omega * omega) / (G * th + G * k * H * (1 - th * th));
  }
  return k;
}

const float = (x) => { const s = String(+x.toPrecision(8)); return /[.e]/.test(s) ? s : `${s}.0`; };
const vec = (v) => `vec4(${v.map(float).join(', ')})`;
const wrap = (x) => x - Math.floor(x);

export class Flow {
  constructor(zone = FLOW_ZONES.zone_reef) {
    const { depth, current: [cx, cz], eddy, swells } = zone, speed = Math.hypot(cx, cz), ahead = Math.atan2(cz, cx);
    this.depth = depth;
    this.current = [cx, cz];
    // Mỗi sóng: [kx, kz, nhịp, pha] và [vx, vz, vy, k]. Xoáy chảy ngang hướng sóng nên không dồn nước vào một chỗ.
    const eddies = SPIN.map(([length, turn], i) => {
      const k = TAU / length, a = ahead + turn, kx = Math.cos(a) * k, kz = Math.sin(a) * k, v = speed * eddy * (1 - i * 0.15);
      return { wave: [kx, kz, kx * cx + kz * cz, i * 2.4], speed: [-Math.sin(a) * v, Math.cos(a) * v, 0, 0] };
    });
    const sea = (k, a, omega, height, phase) => {
      const v = height * omega;
      return { wave: [Math.cos(a) * k, Math.sin(a) * k, omega, phase], speed: [Math.cos(a) * v, Math.sin(a) * v, v, k] };
    };
    const swell = swells.map(([period, height, a], i) => sea(waveNumber(TAU / period, depth), a, TAU / period, height, i * 1.9));
    const surface = WAVES.map((w) => sea(Math.hypot(w.kx, w.kz), Math.atan2(w.kz, w.kx), w.speed, w.height * SURFACE, w.phase));
    this.modes = [...eddies, ...swell, ...surface];
    this.eddies = eddies.length;
    this.slow = eddies.length + swell.length; // rong chỉ theo các sóng này; sóng mặt ngắn không xuống tới đáy
    this.diver = { position: [0, 0, 0], velocity: [0, 0, 0], seen: false };
    this.result = [0, 0, 0];
    this.gains = new Map();
    this.glsl = this.writeGlsl();
  }

  /** Vận tốc nước (m/s) tại một điểm. Không cấp phát: không đưa `out` thì trả mảng dùng chung, lần gọi sau sẽ ghi đè. */
  flowAt(x, y, z, time, out = this.result, o = 0) {
    const { modes, eddies, depth: H } = this, h = Math.min(0, Math.max(y, -H));
    let vx = this.current[0], vy = 0, vz = this.current[1];
    for (let i = 0; i < modes.length; i++) {
      const { wave: w, speed: s } = modes[i], a = w[0] * x + w[1] * z - w[2] * time + w[3];
      let across = Math.sin(a);
      if (i >= eddies) { // sóng biển: nước đi vòng, càng sâu vòng càng dẹt và nhỏ
        const k = s[3], top = Math.exp(k * h) / (1 - Math.exp(-2 * k * H)), low = Math.exp(-2 * k * (h + H));
        across *= top * (1 + low);
        vy -= s[2] * top * (1 - low) * Math.cos(a);
      }
      vx += s[0] * across;
      vz += s[1] * across;
    }
    const { position: p, velocity: v } = this.diver, dx = x - p[0], dy = y - p[1], dz = z - p[2];
    const wake = Math.exp(-(dx * dx + dy * dy + dz * dz) / (DIVER_REACH * DIVER_REACH));
    out[o] = vx + v[0] * wake;
    out[o + 1] = vy + v[1] * wake;
    out[o + 2] = vz + v[2] * wake;
    return out;
  }

  /** Gọi mỗi khung với chỗ thợ lặn: nước quanh người bị kéo theo, rong rẽ ra khi bơi qua. */
  setDiver(x, y, z, dt) {
    const { position: p, velocity: v, seen } = this.diver, next = [x, y, z], k = 1 - Math.exp(-4 * dt);
    const jump = !seen || Math.hypot(x - p[0], y - p[1], z - p[2]) > TELEPORT * Math.max(dt, 1 / 60);
    for (let i = 0; i < 3; i++) {
      const now = jump || dt <= 0 ? 0 : (next[i] - p[i]) / dt * DIVER_PULL;
      v[i] = jump ? 0 : v[i] + (now - v[i]) * k;
      p[i] = next[i];
    }
    this.diver.seen = true;
  }

  /** Cây đáp lại từng sóng thế nào: [biên độ x cos trễ, biên độ x sin trễ] cho mỗi sóng, dùng làm uPlantGain. */
  plantGains(plant) {
    let g = this.gains.get(plant);
    if (g) return g;
    g = new Float32Array(this.slow * 2);
    for (let i = 0; i < this.slow; i++) {
      const r = this.modes[i].wave[2] / plant.rate, re = 1 - r * r, im = 2 * plant.damping * r, size = re * re + im * im;
      g[i * 2] = re / size;
      g[i * 2 + 1] = im / size;
    }
    this.gains.set(plant, g);
    return g;
  }

  /** Bản JS của plantBend: chỗ mới của điểm (x, y, z) trên cây có gốc (rx, ry, rz). */
  bend(plant, x, y, z, rx, ry, rz, time, out = [0, 0, 0], length = plant.length) {
    const gain = this.plantGains(plant), H = this.depth;
    const up = Math.max(y - ry, 0), mid = ry + length * 0.5, h = Math.min(0, Math.max(mid, -H));
    const t = time - plant.lag * up / length - 0.4 * wrap(rx * 0.73 + rz * 0.51);
    let ux = this.current[0], uz = this.current[1];
    for (let i = 0; i < this.slow; i++) {
      const { wave: w, speed: s } = this.modes[i], a = w[0] * rx + w[1] * rz - w[2] * t + w[3], k = s[3];
      const deep = k > 0 ? Math.exp(k * h) * (1 + Math.exp(-2 * k * (h + H))) / (1 - Math.exp(-2 * k * H)) : 1;
      const r = (gain[i * 2] * Math.sin(a) + gain[i * 2 + 1] * Math.cos(a)) * deep;
      ux += s[0] * r;
      uz += s[1] * r;
    }
    const { position: p, velocity: v } = this.diver, qx = rx - p[0], qy = mid - p[1], qz = rz - p[2];
    const wake = Math.exp(-(qx * qx + qy * qy + qz * qz) / (DIVER_REACH * DIVER_REACH));
    ux += v[0] * wake;
    uz += v[2] * wake;
    const size = Math.max(Math.hypot(ux, uz), 1e-5), dx = ux / size, dz = uz / size;
    const angle = Math.max(plant.bend * size / Math.hypot(size, plant.yield), 1e-4); // càng mạnh càng khó uốn thêm
    // Thân cong thành cung tròn nên chiều dài giữ nguyên
    const a = angle * up / length, R = length / angle, px = x - rx, pz = z - rz, side = plant.clump ? 0 : px * dx + pz * dz, half = Math.sin(a / 2);
    const go = 2 * half * half * (R - side);
    out[0] = rx + px + dx * go;
    out[1] = ry + Math.min(y - ry, 0) + Math.sin(a) * (R - side);
    out[2] = rz + pz + dz * go;
    return out;
  }

  writeGlsl() {
    const n = this.modes.length, list = (key) => `vec4[${n}](${this.modes.map((m) => vec(m[key])).join(',\n  ')})`;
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
// Uốn điểm p (và pháp tuyến n) của cây có gốc root, cùng công thức với Flow.bend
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
}`;
  }

  /** Gán uniform cho FLOW_GLSL. `plant` bỏ trống nếu shader chỉ dùng flowAt. u: { tên: location }. */
  setUniforms(gl, u, plant) {
    gl.uniform3fv(u.uFlowDiver, this.diver.position);
    gl.uniform3fv(u.uFlowWake, this.diver.velocity);
    if (!plant) return;
    gl.uniform4f(u.uPlant, plant.length, plant.bend, plant.yield, plant.lag);
    gl.uniform1f(u.uPlantClump, plant.clump ? 1 : 0);
    gl.uniform2fv(u.uPlantGain, this.plantGains(plant));
  }
}

const reef = new Flow();
/** Dòng chảy mặc định của Bãi Rạn, dùng thẳng khi không cần chọn vùng. */
export const flowAt = (x, y, z, time, out, o) => reef.flowAt(x, y, z, time, out, o);
export const FLOW_GLSL = reef.glsl;
