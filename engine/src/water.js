// Nước: bảng số theo vùng và độ sâu, cùng các hàm GLSL mà mọi shader dùng chung.
import { clamp, lerp } from './math.js';
import { bindTexture } from './gl.js';

export const MAX_SPOTS = 2;
export const CAUSTICS_UNIT = 4;

// Cùng bảng số với game (src/engine/water.ts, phòng đồ họa v1.1). Linear, trên mỗi mét.
// c: tắt dần theo đường nhìn. kd: tắt dần theo độ sâu. color: màu nước.
/** Mỗi vùng là danh sách mốc độ sâu, giữa hai mốc thì nội suy. */
export const WATER_ZONES = {
  zone_reef: [
    { depth: 0, c: [0.4, 0.2, 0.17], kd: [0.24, 0.05, 0.038], color: [0.055, 0.345, 0.375] },
    { depth: 8, c: [0.42, 0.215, 0.18], kd: [0.24, 0.05, 0.038], color: [0.042, 0.272, 0.33] },
    { depth: 25, c: [0.44, 0.215, 0.165], kd: [0.24, 0.05, 0.038], color: [0.01, 0.14, 0.29] },
  ],
  zone_wall: [
    { depth: 8, c: [0.34, 0.125, 0.1], kd: [0.24, 0.05, 0.036], color: [0.022, 0.2, 0.29] },
    { depth: 25, c: [0.36, 0.135, 0.105], kd: [0.24, 0.05, 0.036], color: [0.01, 0.14, 0.29] },
  ],
  zone_fjord: [
    { depth: 0, c: [0.42, 0.25, 0.27], kd: [0.25, 0.08, 0.074], color: [0.028, 0.13, 0.18] },
    { depth: 35, c: [0.42, 0.25, 0.27], kd: [0.25, 0.08, 0.074], color: [0.022, 0.108, 0.165] },
  ],
};

export function waterAt(zone, depth) {
  let i = 0;
  while (i < zone.length - 2 && depth > zone[i + 1].depth) i++;
  const a = zone[i], b = zone[Math.min(i + 1, zone.length - 1)];
  const t = a === b ? 0 : clamp((depth - a.depth) / (b.depth - a.depth), 0, 1);
  const out = {};
  for (const k in a) out[k] = Array.isArray(a[k]) ? a[k].map((x, j) => lerp(x, b[k][j], t)) : lerp(a[k], b[k], t);
  return out;
}

export const WATER_GLSL = /* glsl */ `
uniform vec3 uEye;
uniform float uTime;
uniform vec3 uWaterC;       // mất sáng theo đường nhìn, mỗi mét
uniform vec3 uWaterKd;      // mất sáng theo độ sâu, mỗi mét
uniform vec3 uWaterColor;
uniform float uCausticsBlur;  // log2(góc của một điểm ảnh / cỡ texel vân sáng)
uniform sampler2D uCaustics;
uniform vec3 uSunDir;       // hướng từ vật tới mặt trời, đã khúc xạ dưới nước
uniform vec3 uSunColor;
uniform vec3 uAmbient;      // ánh sáng trời từ trên xuống, chưa nhân depthLight
uniform int uSpotCount;
uniform vec3 uSpotPos[${MAX_SPOTS}];
uniform vec3 uSpotDir[${MAX_SPOTS}];
uniform vec3 uSpotColor[${MAX_SPOTS}];
uniform vec3 uSpotCone[${MAX_SPOTS}];  // cos mép trong, cos mép ngoài, tầm chiếu

// Đỏ tắt chậm hơn trong 2-3 m đầu để con vật trước mặt giữ màu (cố ý lệch vật lý).
vec3 waterTransmit(float d) {
  return exp(-uWaterC * vec3(d * d / (d + 2.5), d, d));
}
// Kênh đỏ tắt chậm hơn thật: cân trắng như máy quay lặn, mắt xuống sâu quá 8 m thì bớt dần
vec3 depthLight(float y) {
  return exp(-uWaterKd * vec3(0.35 + 0.3 * clamp((-uEye.y - 8.0) / 12.0, 0.0, 1.0), 1.0, 1.0) * max(-y, 0.0));
}
// Nghiệm đúng của tích phân tán xạ trên d mét theo hướng dir, ánh sáng giảm theo độ sâu. Cùng công thức với game
vec3 waterInscatter(vec3 dir, float d) {
  vec3 k = max(uWaterC - uWaterKd * dir.y, vec3(0.02));
  float mu = max(dot(dir, uSunDir), 0.0), up = uEye.y < 0.0 ? dir.y : 0.0;
  // Ánh sáng dồn từ trên xuống: ngước lên sáng đục như sữa, nhìn xuống tối dần
  float phase = (0.78 + 1.1 * pow(mu, 5.0) + 1.4 * pow(mu, 40.0)) * (max(1.0 + 0.85 * up, 0.55) + 0.9 * max(up, 0.0) * up);
  return uWaterColor * exp(uWaterKd * min(uEye.y, 0.0)) * (uWaterC / k) * (1.0 - exp(-k * d)) * phase;
}
// Quãng đường nằm dưới nước trên đoạn mắt -> điểm
float waterPath(vec3 p) {
  float d = distance(uEye, p);
  float top = max(uEye.y, p.y), low = min(uEye.y, p.y);
  if (top <= 0.0) return d;
  if (low >= 0.0) return 0.0;
  return d * low / (low - top);
}
// Phần màu của vật còn tới mắt qua d mét nước: vài mét trước mắt nước gần như trong, xa hơn mới phủ màu
vec3 objectTransmit(float d) {
  return exp(-uWaterC * d * d / (d + vec3(9.0, 4.0, 4.0)));
}
vec3 applyWater(vec3 color, vec3 p) {
  float d = waterPath(p);
  // Vật ở tầm vài mét đậm màu hơn chút cho khỏi tiệp vào nhau
  float pop = uEye.y < 0.0 ? 1.0 + 0.28 * smoothstep(0.7, 1.8, d) * exp(-d / 7.0) : 1.0;
  color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, pop), 0.0);
  // Sương nước lên sớm hơn phần màu bị nuốt một chút, để khe đá ở xa không đen kịt
  return color * objectTransmit(d) + waterInscatter(normalize(p - uEye), d * d / (d + 2.6));
}
vec3 causticsTex(vec2 uv, float lod) {
  vec3 t = textureLod(uCaustics, uv, lod).rgb;
  return t * t * 6.0;
}
// Vân sáng mặt nước chiếu xuống, trung bình xấp xỉ 1: hai lớp trôi ngược nhau, lấy min
vec3 causticsAt(vec3 p) {
  float z = max(-p.y, 0.0);
  vec2 q = p.xz + uSunDir.xz / max(uSunDir.y, 0.2) * z;
  // Xa hoặc nhìn xiên thì một điểm ảnh phủ nhiều texel (7 mm): chọn mip theo cạnh dài của nó để vân không vụn thành hàng chấm
  vec3 v = p - uEye;
  float d2 = dot(v, v), foot = log2(d2 / (abs(v.y) + 0.1 * sqrt(d2)) + 1e-6);
  float lod = max(clamp(z * 0.12, 0.0, 3.0), foot + uCausticsBlur);
  // Nhân hai lớp: trung bình đúng 1 ở mọi mip, không có vết cắt thẳng như khi lấy min
  vec3 a = textureLod(uCaustics, q * 0.27 + vec2(0.021, 0.013) * uTime, lod).rgb;
  vec3 b = textureLod(uCaustics, mat2(0.8, 0.6, -0.6, 0.8) * q * 0.21 - vec2(0.017, 0.024) * uTime, lod).rgb;
  return mix(vec3(1.0), a * b * 8.07, exp(-z / 22.0) * smoothstep(0.0, 0.8, z));
}
// Nắng tới điểm p (chưa tính bóng đổ và góc chiếu)
vec3 sunAt(vec3 p) { return uSunColor * depthLight(p.y) * causticsAt(p); }
// Ánh sáng đèn lặn thứ i tới điểm p; L là hướng từ p về đèn
vec3 spotAt(int i, vec3 p, out vec3 L) {
  vec3 v = uSpotPos[i] - p;
  float d = length(v);
  L = v / max(d, 1e-4);
  float cone = smoothstep(uSpotCone[i].y, uSpotCone[i].x, dot(-L, uSpotDir[i]));
  float r = clamp(1.0 - pow(d / uSpotCone[i].z, 4.0), 0.0, 1.0);
  return uSpotColor[i] * waterTransmit(d) * (cone * cone * r * r / (d * d + 0.15));
}
`;

const spotPos = new Float32Array(MAX_SPOTS * 3), spotDir = new Float32Array(MAX_SPOTS * 3);
const spotColor = new Float32Array(MAX_SPOTS * 3), spotCone = new Float32Array(MAX_SPOTS * 3);

/** Gán mọi uniform của WATER_GLSL. ctx là đối tượng khung hình mà renderer đưa cho từng pass. */
export function setWaterUniforms(gl, u, ctx) {
  const { water, camera, spots } = ctx;
  gl.uniform3f(u.uEye, camera.world[12], camera.world[13], camera.world[14]);
  gl.uniform1f(u.uTime, ctx.time);
  gl.uniform3fv(u.uWaterC, water.c);
  gl.uniform3fv(u.uWaterKd, water.kd);
  gl.uniform3fv(u.uWaterColor, water.color);
  gl.uniform1f(u.uCausticsBlur, Math.log2(2 / (camera.projection[5] * ctx.height) * 0.27 * 512));
  gl.uniform3fv(u.uSunDir, ctx.sunDirection);
  gl.uniform3fv(u.uSunColor, ctx.sunColor);
  gl.uniform3fv(u.uAmbient, ctx.ambient);
  gl.uniform1i(u.uSpotCount, spots.length);
  if (u.uCaustics) bindTexture(gl, CAUSTICS_UNIT, ctx.caustics, u.uCaustics);
  if (!spots.length) return;
  spots.forEach((s, i) => {
    spotPos.set(s.position, i * 3);
    spotDir.set(s.direction, i * 3);
    spotColor.set(s.color, i * 3);
    spotCone.set([s.cosInner, s.cosOuter, s.range], i * 3);
  });
  gl.uniform3fv(u.uSpotPos, spotPos);
  gl.uniform3fv(u.uSpotDir, spotDir);
  gl.uniform3fv(u.uSpotColor, spotColor);
  gl.uniform3fv(u.uSpotCone, spotCone);
}
