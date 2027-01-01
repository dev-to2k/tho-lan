// Nước: bảng số theo vùng và độ sâu, cùng các hàm GLSL mà mọi shader dùng chung.
import { clamp, lerp } from './math.js';
import { bindTexture } from './gl.js';

export const MAX_SPOTS = 2;
export const CAUSTICS_UNIT = 4;

// Số của phòng đồ họa (studio/art/lookdev/underwater.js, v1). Linear, trên mỗi mét.
// c: tắt dần theo đường nhìn. kd: tắt dần theo độ sâu. color: màu nước.
/** Mỗi vùng là danh sách mốc độ sâu, giữa hai mốc thì nội suy. */
export const WATER_ZONES = {
  zone_reef: [
    // c đã trừ 1/4 phần tán xạ hẹp về trước: phần đó vẫn tới mắt, chỉ bị nhòe (xem seaBlur)
    { depth: 0, c: [0.355, 0.16, 0.135], kd: [0.24, 0.05, 0.038], color: [0.05, 0.33, 0.325] },
    { depth: 8, c: [0.37, 0.172, 0.143], kd: [0.24, 0.05, 0.038], color: [0.035, 0.27, 0.29] },
  ],
  zone_wall: [
    { depth: 8, c: [0.37, 0.16, 0.127], kd: [0.24, 0.05, 0.036], color: [0.022, 0.2, 0.29] },
    { depth: 25, c: [0.39, 0.172, 0.131], kd: [0.24, 0.05, 0.036], color: [0.01, 0.14, 0.29] },
  ],
  zone_fjord: [
    { depth: 0, c: [0.42, 0.25, 0.27], kd: [0.25, 0.08, 0.074], color: [0.03, 0.125, 0.165] },
    { depth: 35, c: [0.42, 0.25, 0.27], kd: [0.25, 0.08, 0.074], color: [0.025, 0.105, 0.15] },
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
// 0.45 ở kênh đỏ: cân trắng như máy quay lặn
vec3 depthLight(float y) {
  return exp(-uWaterKd * vec3(0.45, 1.0, 1.0) * max(-y, 0.0));
}
// Nghiệm đúng của tích phân tán xạ trên d mét theo hướng dir, ánh sáng giảm theo độ sâu
vec3 waterInscatter(vec3 dir, float d) {
  vec3 k = max(uWaterC - uWaterKd * dir.y, vec3(0.02));
  float mu = max(dot(dir, uSunDir), 0.0);
  // Nước sâu: nhìn xuống tối bằng 1/3 nhìn ngang, nhìn lên sáng hơn. Ở nông cát hắt sáng lên nên phần dưới không tối
  float deep = clamp(-uEye.y / 15.0, 0.0, 1.0);
  float phase = 0.78 * exp(dir.y * (dir.y > 0.0 ? 0.6 : deep * 1.15)) + 1.1 * pow(mu, 5.0) + 1.4 * pow(mu, 40.0);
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
vec3 applyWater(vec3 color, vec3 p) {
  float d = waterPath(p);
  return color * waterTransmit(d) + waterInscatter(normalize(p - uEye), d);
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
