// Nền trời/nước và mặt biển nhìn từ dưới, từ trên. Bảng sóng nằm ở src/waves.js.
import { WATER_GLSL } from '../water.js';
import { WAVES, WAVES_GLSL } from '../waves.js';

// Lưới mặt biển: các vòng tròn quanh mắt, ô to dần ra xa. 96 vòng là 18432 tam giác.
// Mắt chìm sâu thì dùng lưới 40 vòng: tam giác nhỏ vài điểm ảnh bắt card tô lại viền nhiều lần.
export const SURFACE_RINGS = { near: 96, deep: 40 };
export const ringGrowth = (rings) => 9.6 / rings;
export const surfaceVertex = (rings) => (u, v) => {
  const ring = Math.round(v * rings), a = -u * Math.PI * 2;
  // 3 vòng cuối kéo thẳng tới chân trời
  const r = ring === 0 ? 0 : ring > rings - 3 ? 500 * 4 ** (ring - rings + 3) : 0.03 * Math.exp(ringGrowth(rings) * (ring - 1));
  // Vòng đầu nhỏ hơn near: tam giác có đỉnh ngay trong mắt thì card đồ họa vẽ thiếu
  return [Math.cos(a) * r, 0, Math.sin(a) * r];
};

// Các tầng gợn nhỏ, tính sẵn để shader khỏi gọi cos, sin, sqrt cho từng điểm ảnh
const RIPPLES = Array.from({ length: 7 }, (_, i) => {
  const r = i * i * 0.77 + i * 2.1 + 0.5, k = 4.2 * 1.62 ** i;
  return { wave: [Math.cos(r) * k, Math.sin(r) * k, Math.sqrt(9.8 * k), r * 3], size: 1 / k };
});
const num = (x) => x.toFixed(7);
const RIPPLES_GLSL = `
// hướng x số sóng, tốc độ pha, pha
const vec4 RIPPLE[7] = vec4[7](${RIPPLES.map((r) => `vec4(${r.wave.map(num).join(', ')})`).join(', ')});
const float RIPPLE_SIZE[7] = float[7](${RIPPLES.map((r) => num(r.size)).join(', ')});`;

const SKY = `
// Hướng mặt trời thật trên không, bẻ ngược từ hướng đã khúc xạ dưới nước
vec3 airSun() {
  vec2 h = uSunDir.xz * 1.333;
  return normalize(vec3(h.x, sqrt(max(1.0 - dot(h, h), 0.003)), h.y));
}
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + 1.0), f.x), f.y);
}
// Trời không có đĩa mặt trời. octaves = 0 là không mây
vec3 skyColor(vec3 d, int octaves) {
  float h = clamp(d.y, 0.0, 1.0), m = max(dot(d, airSun()), 0.0);
  vec3 c = mix(vec3(0.5, 0.74, 0.98), vec3(0.05, 0.21, 0.66), pow(h, 0.5)) * 0.95;
  c += vec3(1.0, 0.95, 0.85) * (pow(m, 24.0) * 0.6 + pow(m, 5.0) * 0.08);
  if (octaves > 0 && h > 0.01) {
    vec2 p = d.xz / (h + 0.12) * 1.6 + uTime * 0.004;
    float n = 0.0, a = 0.5, sum = 0.0;
    for (int i = 0; i < octaves; i++) {
      n += noise2(p) * a;
      sum += a;
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      a *= 0.5;
    }
    float cover = smoothstep(0.5, 0.9, n / sum) * smoothstep(0.01, 0.16, h);
    c = mix(c, vec3(1.2, 1.2, 1.18) * (0.85 + 0.35 * pow(m, 4.0)), cover * 0.75);
  }
  return c;
}
// Đĩa mặt trời, blur là độ nhòe (bình phương radian) do gợn sóng nhỏ hơn điểm ảnh
vec3 sunDisc(vec3 d, float blur) {
  float n = 1.0 / (1.0 / 1500.0 + blur);
  return vec3(1.0, 0.95, 0.85) * pow(max(dot(d, airSun()), 0.0), n) * n * 0.04;
}`;

export const BACKGROUND_FS = `#version 300 es
precision highp float;
${WATER_GLSL}
${WAVES_GLSL}
${SKY}
in vec2 vUv;
out vec4 outColor;
uniform mat4 uInvViewProjection;
vec3 unproject(float z) {
  vec4 p = uInvViewProjection * vec4(vUv * 2.0 - 1.0, z, 1.0);
  return p.xyz / p.w;
}
void main() {
  vec3 dir = normalize(unproject(1.0) - uEye);
  float under = step(uEye.y, 0.0);
  // Mắt ngay mặt nước: xét từng điểm ảnh, kính lặn ngập tới đâu thì thấy nước tới đó.
  // Mép nước bám trên kính dày khoảng 1,5 mm nên vạch nước mềm, không răng cưa
  if (abs(uEye.y) < 0.5) {
    vec3 lens = unproject(-1.0);
    under = 1.0 - smoothstep(0.0, 0.0015, lens.y - waveAt(lens.xz, uTime, 0.0).z);
  }
  if (dir.y < 0.0) under = 1.0;
  vec3 c = vec3(0.0);
  if (under > 0.0) c = waterInscatter(dir, 200.0) * under;
  if (under < 1.0) c += (skyColor(dir, SKY_OCTAVES) + sunDisc(dir, 0.0)) * (1.0 - under);
  outColor = vec4(min(c, vec3(60.0)), 1.0);
}`;

export const SURFACE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
uniform mat4 uViewProjection;
uniform vec3 uEye;
uniform float uTime;
uniform float uGrowth; // ô lưới to dần: cỡ ô = khoảng cách x uGrowth
${WAVES_GLSL}
out vec3 vWorld;
out vec2 vSlope;
void main() {
  vec2 p = aPosition.xz + uEye.xz;
  vec3 w = waveAt(p, uTime, length(aPosition.xz) * uGrowth);
  vSlope = w.xy;
  vWorld = vec3(p.x, w.z, p.y);
  gl_Position = uViewProjection * vec4(vWorld, 1.0);
  // Mặt biển tới tận chân trời, xa hơn tầm cắt của camera
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);
}`;

// Màu ra đã nhân sẵn alpha; alpha < 1 để nhìn xuyên xuống đáy khi đứng trên mặt nước.
export const SURFACE_FS = `#version 300 es
precision highp float;
${WATER_GLSL}
${WAVES_GLSL}
${RIPPLES_GLSL}
${SKY}
in vec3 vWorld;
in vec2 vSlope;
out vec4 outColor;

// xy: độ dốc mặt nước. z: phần dốc đã bỏ vì sóng nhỏ hơn điểm ảnh (phương sai)
vec3 surfaceSlope(vec2 p, vec2 dx, vec2 dy) {
  vec2 g = vec2(0.0);
  float lost = 0.0;
#ifdef LOW
  g = vSlope;
#else
  for (int i = 0; i < ${WAVES.length}; i++) {
    vec4 w = WAVES[i];
    float a = dot(w.xy, p) - w.w * uTime + WAVE_PHASE[i], s = w.z * w.z * dot(w.xy, w.xy) * 0.2;
    vec2 q = vec2(dot(w.xy, dx), dot(w.xy, dy));
    float keep = exp(-0.6 * dot(q, q));
    g += w.xy * w.z * exp(sin(a) - 1.0) * cos(a) * keep;
    lost += s * (1.0 - keep * keep);
  }
#endif
  // Gợn nhỏ chỉ có trong ánh sáng: lớp sau bị lớp trước xô lệch nên không lặp đều
  vec2 warp = sin(p.yx * vec2(1.13, 0.87) + p * vec2(0.47, -0.59) + uTime * vec2(0.21, -0.17));
  float gust = 0.085 * (1.0 + 0.45 * warp.x * warp.y);
  p += warp * 0.24 + sin(p.yx * vec2(2.9, -2.3) + warp * 2.0) * 0.07;
  for (int i = 0; i < DETAIL; i++) {
    vec4 w = RIPPLE[i];
    vec2 d = w.xy;
    // Uốn cong từng ngọn gợn: ngọn thẳng bắt chéo nhau thì thành lưới chấm
    float bend = sin(dot(vec2(-d.y, d.x), p) * 0.27 + w.w * 1.7);
    float a = dot(d, p) - uTime * w.z + w.w + bend * 1.8;
    vec2 q = vec2(dot(d, dx), dot(d, dy));
    float keep = exp(-0.6 * dot(q, q));
    vec2 s = d * (RIPPLE_SIZE[i] * gust * (0.95 + 0.45 * bend) * cos(a));
    g += s * keep;
    lost += 0.0036 * (1.0 - keep * keep);
    p += s * (1.6 * RIPPLE_SIZE[i]);
  }
  return vec3(g, lost);
}

vec3 fromBelow(vec3 v, vec3 slope) {
  vec3 n = normalize(vec3(slope.x, -1.0, slope.y));
  float ci = dot(-v, n);
  if (ci < 0.03) { n = normalize(n - v * (0.03 - ci)); ci = 0.03; }
  // x = cos² góc khúc xạ, âm là phản xạ toàn phần. Ngay góc tới hạn độ truyền sáng dốc đứng, nên lấy trung bình
  // trên bề rộng w của một điểm ảnh, cộng phần gợn nhỏ hơn điểm ảnh
  float x = 1.0 - 1.777 * (1.0 - ci * ci);
  float w = clamp(fwidth(x) + 1.5 * sqrt(slope.z), 0.02, 0.7), ct = sqrt(0.5 * (x + sqrt(x * x + w * w * 0.25)));
  float F = 1.0 - 0.98 * (1.0 - pow(1.0 - min(ct, 1.0), 5.0)) * smoothstep(-w, w, x);
  vec3 up = normalize(1.333 * v + (1.333 * ci - ct) * n);
  up.y = abs(up.y);
  vec3 down = reflect(v, n);
  down.y = -abs(down.y);
  // Phản xạ toàn phần soi lại lòng nước và nền cát sáng nắng: nhờ vậy trần nước có màu bạc
  float path = 3.5 / (0.12 - down.y);
  float away = smoothstep(2.0, 7.0, distance(vWorld, uEye)), net = 1.0; // xa thì vân sáng vụn thành hạt, lấy trung bình
  if (away < 1.0) {
    vec2 sand = vWorld.xz + down.xz * path;
    float lod = clamp(0.6 + log2(1.0 + distance(vWorld, uEye) / (abs(v.y) + 0.05)) * 0.8, 1.5, 7.0);
    net = mix(min(causticsTex(sand * 0.27 + 0.021 * uTime, lod).g, causticsTex(sand.yx * 0.21 - 0.02 * uTime, lod).g) * 1.75, 1.0, away);
  }
  vec3 refl = waterInscatter(down, path) + uSunColor * vec3(0.17, 0.165, 0.14) * (0.5 + 0.6 * net) * depthLight(-4.0) * waterTransmit(path);
  vec3 sky = vec3(0.0);
  // 1.777: chùm sáng bó hẹp lại khi vào nước nên trời trong cửa sổ Snell sáng hơn
  if (F < 1.0) sky = skyColor(up, SURFACE_OCTAVES) * 1.777 + sunDisc(up, 0.0002 + slope.z * 0.2);
  float d = waterPath(vWorld);
  return mix(sky, refl, F) * waterTransmit(d) + waterInscatter(v, d);
}

vec4 fromAbove(vec3 v, vec3 slope, float dist) {
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float ci = max(dot(-v, n), 0.02), rough = sqrt(slope.z + 0.0005);
  // Gợn xa nhỏ hơn điểm ảnh làm biển bớt soi gương ở chân trời
  float F = 0.02 + 0.98 * pow(1.0 - ci, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));
  vec3 r = reflect(v, n);
  r.y = abs(r.y) + rough * 0.6;
  vec3 c = skyColor(normalize(r), SURFACE_OCTAVES) * F;
  // Vệt nắng: bao nhiêu phần gợn sóng đang nghiêng đúng góc để hắt nắng vào mắt
  vec3 h = normalize(airSun() - v);
  vec2 off = h.xz / max(h.y, 0.05) + slope.xy;
  float s2 = slope.z + 0.0012;
  float glint = exp(-dot(off, off) / (2.0 * s2)) / (6.2832 * s2);
  float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(-v, h), 0.0), 5.0);
  glint *= Fh / (4.0 * max(-v.y, 0.06) * pow(h.y, 4.0));
  c += uSunColor * glint / (1.0 + glint * 0.5); // nén lại để vệt nắng không cháy thành mảng trắng
  // Thân sóng: ngọn và sườn quay về nắng sáng xanh, bụng sóng tối, nhờ vậy thấy được hình khối
  float body = clamp(0.35 + vWorld.y * 4.0 - dot(slope.xy, airSun().xz) * 2.0, 0.0, 1.2);
  c += uWaterColor * vec3(0.5, 0.95, 0.85) * (1.0 - F) * body * 0.55;
  F = mix(F, 1.0, 0.35);
  // Ra xa thì thấy màu biển sâu chứ không thấy đáy
  float deep = smoothstep(5.0, 45.0, dist);
  c += uWaterColor * vec3(0.2, 0.3, 0.48) * (1.0 - F) * deep;
  F = mix(F, 1.0, deep);
  float haze = 1.0 - exp(-dist / 1800.0);
  return vec4(mix(c, skyColor(vec3(v.x, 0.0, v.z), 0), haze), mix(F, 1.0, haze));
}

void main() {
  vec3 v = vWorld - uEye;
  float dist = length(v);
  v /= dist;
  vec2 dx = dFdx(vWorld.xz), dy = dFdy(vWorld.xz);
  // Xa quá thì chỉ còn màu nước, khỏi tính sóng
  if (uEye.y < -0.5 && min(uWaterC.g, uWaterC.b) * dist > 7.0) {
    outColor = vec4(waterInscatter(v, dist), 1.0);
    return;
  }
  vec3 slope = surfaceSlope(vWorld.xz, dx, dy);
  vec4 c = gl_FrontFacing ? fromAbove(v, slope, dist) : vec4(fromBelow(v, slope), 1.0);
  outColor = vec4(min(c.rgb, vec3(40.0)), c.a);
}`;

/** Bản rẻ cho low: 3 tầng gợn, không mây trong phản chiếu. */
export const SURFACE_DEFINES = {
  low: { LOW: 1, DETAIL: 3, SKY_OCTAVES: 3, SURFACE_OCTAVES: 0 },
  medium: { DETAIL: 5, SKY_OCTAVES: 4, SURFACE_OCTAVES: 2 },
  high: { DETAIL: 7, SKY_OCTAVES: 5, SURFACE_OCTAVES: 3 },
};
