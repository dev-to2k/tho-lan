// Hậu kỳ: bóng tiếp xúc (AO) ở 1/2, tia nắng ở 1/4 độ phân giải, bloom, tone mapping.
import { WATER_GLSL } from '../water.js';
import { IGN } from './common.js';

const BAYER = `
// 16 giá trị rải đều trong ô 4x4, nên làm mờ 4x4 là hết sạch hạt
float bayer(ivec2 p) {
  p &= 3;
  int x = p.x ^ p.y, y = p.y;
  return (float(((x & 1) << 3) | ((y & 1) << 2) | (x & 2) | ((y & 2) >> 1)) + 0.5) / 16.0;
}`;
const DEPTH = `
uniform highp sampler2D uDepth;
uniform vec2 uNearFar;
// Khoảng cách theo trục nhìn, mét
float viewZ(vec2 uv) {
  return uNearFar.x * uNearFar.y / (uNearFar.y - texture(uDepth, uv).r * (uNearFar.y - uNearFar.x));
}`;

// Bóng tiếp xúc ở 1/2 độ phân giải. Ra một số: phần ánh sáng còn lại
export const AO_FS = `#version 300 es
precision highp float;
${WATER_GLSL}
${DEPTH}
${BAYER}
in vec2 vUv;
out vec4 outColor;
uniform vec2 uTan; // nửa bề rộng, nửa bề cao khung nhìn ở cách mắt 1 m

// Tọa độ theo mắt: phải, lên, ra trước
vec3 viewAt(vec2 uv) { return vec3((uv * 2.0 - 1.0) * uTan, 1.0) * viewZ(uv); }

void main() {
  vec3 p = viewAt(vUv);
  // Nước giữa mắt và vật không bị AO làm tối; chìm gần hết vào màu nước thì khỏi tính
  float seen = dot(waterTransmit(length(p)), vec3(0.2, 0.5, 0.3));
  outColor = vec4(1.0);
  if (seen < 0.02 || p.z > uNearFar.y * 0.99) return;
  // Pháp tuyến dựng từ depth: chọn phía lệch ít hơn để không vẹo ở mép vật
  vec2 px = 1.0 / vec2(textureSize(uDepth, 0));
  vec3 l = viewAt(vUv - vec2(px.x, 0.0)), r = viewAt(vUv + vec2(px.x, 0.0)), d = viewAt(vUv - vec2(0.0, px.y)), u = viewAt(vUv + vec2(0.0, px.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p;
  vec3 dy = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p;
  vec3 n = normalize(cross(dy, dx));
  float noise = bayer(ivec2(gl_FragCoord.xy)), radius = 0.6, sum = 0.0;
  vec2 reach = min(0.5 * radius / (uTan * p.z), vec2(0.2));
  for (int i = 0; i < AO_TAPS; i++) {
    float t = (float(i) + noise) / float(AO_TAPS);
    float th = (float(i) + noise) * 2.399963 + noise * 6.2831853;
    vec2 uv = vUv + vec2(cos(th), sin(th)) * reach * t;
    if (uv != clamp(uv, 0.0, 1.0)) continue;
    vec3 v = viewAt(uv) - p;
    float vv = dot(v, v), vn = dot(v, n) - 0.003 * p.z;
    float f = max(1.0 - vv / (radius * radius), 0.0);
    sum += f * f * max(vn, 0.0) / (sqrt(vv) + 0.02);
  }
  outColor = vec4(mix(1.0, clamp(1.0 - sum * 2.6 / float(AO_TAPS), 0.0, 1.0), seen));
}`;

// Tia nắng ở 1/4 độ phân giải: ánh sáng cộng thêm
export const RAYS_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${WATER_GLSL}
${BAYER}
in vec2 vUv;
out vec4 outColor;
uniform highp sampler2D uDepth;
uniform mat4 uInvViewProjection;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform vec3 uShadowInfo;
uniform float uRays; // cường độ

// Nắng bị mặt sóng chụm lại: hai lớp trôi ngược nhau, lấy min nên thành vệt mảnh. Trả về độ lệch so với trung bình
float focusAt(vec2 q) {
  float a = textureLod(uCaustics, q * 0.25 + vec2(0.0042, 0.0026) * uTime, 4.4).g;
  float b = textureLod(uCaustics, mat2(0.64, -0.48, 0.48, 0.64) * q * 0.25 - vec2(0.0034, 0.0048) * uTime + 0.37, 4.4).g;
  float m = min(a, b);
  return m * m * 4.46 - 0.41;
}
// Nắng lọt từng mảng: chỗ có tia chỗ không, to nhỏ khác nhau
float patchAt(vec2 q) {
  float n = sin(q.x * 0.43 + 1.7 * sin(q.y * 0.31 + uTime * 0.05)) + sin(q.y * 0.57 - q.x * 0.19 - uTime * 0.07);
  return smoothstep(0.1, 1.9, n + 0.7 * sin(q.x * 1.7 + 2.1 * sin(q.y * 0.9) + uTime * 0.11)) * 1.25;
}

void main() {
  vec4 h = uInvViewProjection * vec4(vec3(vUv, texture(uDepth, vUv).r) * 2.0 - 1.0, 1.0);
  vec3 dir = h.xyz / h.w - uEye;
  float maxD = length(dir);
  dir /= maxD;
  maxD = min(maxD, 60.0);
  if (dir.y > 0.0) maxD = min(maxD, -uEye.y / dir.y);
  // Mẫu nằm trên các ống trụ quanh trục nắng đi qua mắt: vệt chạy dọc mặt trụ nên luôn liền, ít mẫu vẫn không đứt khúc
  float away = max(length(cross(dir, uSunDir)), 0.02), sum = 0.0, total = 0.05;
  vec2 tilt = uSunDir.xz / uSunDir.y;
  for (int i = 0; i < RAY_STEPS; i++) {
    float s = (float(i) + 0.5) / float(RAY_STEPS), grow = pow(s, 0.3);
    float t = 16.0 * s * grow / away, dt = 20.8 * grow / (float(RAY_STEPS) * away);
    if (t - 0.5 * dt > maxD) break; // đã khuất sau vật
    vec3 p = uEye + dir * t;
    float depth = max(-p.y, 0.0), w = exp(-uWaterC.g * t - uWaterKd.g * depth) * dt * clamp((maxD - t) / dt + 0.5, 0.0, 1.0);
    total += w;
    vec2 q = p.xz - tilt * p.y;
    float beam = patchAt(q);
    if (beam == 0.0) continue;
    beam *= focusAt(q) * smoothstep(0.7, 4.0, t) * exp(-depth * 0.05) * (0.5 + 0.5 * smoothstep(0.0, 1.5, depth));
    if (beam > 0.0 && uShadowInfo.z > 0.5) {
      vec3 c = (uShadowMatrix * vec4(p, 1.0)).xyz;
      if (all(lessThan(abs(c - 0.5), vec3(0.5)))) beam *= texture(uShadow, c);
    }
    sum += w * beam;
  }
  float toSun = mix(0.5, 1.0, smoothstep(-0.7, 0.6, dot(dir, uSunDir)));
  // Nền tán xạ đã có trong vật liệu, tia chỉ làm sáng tối quanh nó. Tắt dần khi mắt lên gần mặt nước
  vec3 glow = waterInscatter(dir, maxD) * max(sum / total * 3.6 * uRays * toSun * smoothstep(0.0, 0.4, -uEye.y), -0.6);
  // Luồng đèn lặn
  float stepLen = min(maxD, 22.0) / float(RAY_STEPS), t = bayer(ivec2(gl_FragCoord.xy)) * stepLen;
  for (int i = 0; i < (uSpotCount > 0 ? RAY_STEPS : 0); i++) {
    for (int k = 0; k < uSpotCount; k++) {
      vec3 L;
      glow += spotAt(k, uEye + dir * t, L) * waterTransmit(t) * vec3(0.0004, 0.0006, 0.0006) * smoothstep(0.2, 1.6, t) * stepLen;
    }
    t += stepLen;
  }
  outColor = vec4(glow, 1.0);
}`;

// Lấy 4 mẫu quanh điểm, bỏ mẫu lệch độ sâu để không lem viền
const SOFT = `
${DEPTH}
vec4 soft(sampler2D source, vec2 uv, float d, float offset, float center) {
  vec2 px = 1.0 / vec2(textureSize(source, 0));
  vec4 sum = vec4(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 q = uv + (vec2(i & 1, i >> 1) * (2.0 * offset) - offset + center) * px;
    float w = 1.0 / (0.05 + max(abs(viewZ(q) - d) / d - 0.02, 0.0));
    sum += texture(source, q) * w;
    wsum += w;
  }
  return sum / wsum;
}`;

// Làm mờ 4x4 cả hai rồi gộp, 1/2 độ phân giải. rgb: ánh sáng cộng thêm, a: phần AO nhân vào
export const ATMOSPHERE_BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uAo, uRayTex;
${SOFT}
void main() {
  float d = viewZ(vUv);
  // Lấy quanh góc ô gần nhất của ảnh 1/4 để bốn mẫu chia đều đúng 16 ô, không thì còn sọc
  vec2 size = vec2(textureSize(uRayTex, 0)), corner = floor(vUv * size + 0.5) / size;
  outColor = vec4(soft(uRayTex, corner, d, 1.0, 0.0).rgb, soft(uAo, vUv, d, 1.0, 0.5).r);
}`;

// Phóng lên và trộn vào ảnh
export const ATMOSPHERE_APPLY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
${SOFT}
void main() { outColor = soft(uSource, vUv, viewZ(vUv), 0.5, 0.0); }`;

// Lấy phần sáng chói, thu còn 1/4: bốn mẫu, mỗi mẫu là trung bình 2x2 nên phủ kín ô 4x4
export const BLOOM_FIRST_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
vec3 tap(vec2 o) {
  vec3 c = texture(uSource, vUv + o / vec2(textureSize(uSource, 0))).rgb;
  float l = max(c.r, max(c.g, c.b));
  return c * (max(l - 0.9, 0.0) / (max(l, 1e-4) * (1.0 + l * 0.1))); // chia thêm để đốm sáng không nhấp nháy
}
void main() {
  outColor = vec4((tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, -1.0))) / 4.0, 1.0);
}`;

export const BLOOM_DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
vec3 tap(vec2 o) { return texture(uSource, vUv + o / vec2(textureSize(uSource, 0))).rgb; }
void main() {
  outColor = vec4((tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, -1.0))) / 8.0, 1.0);
}`;

export const BLOOM_UP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
void main() {
  vec2 h = 0.5 / vec2(textureSize(uSource, 0));
  vec3 s = texture(uSource, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture(uSource, vUv + vec2(h.x * 2.0, 0.0)).rgb
    + texture(uSource, vUv + vec2(0.0, h.y * 2.0)).rgb + texture(uSource, vUv + vec2(0.0, -h.y * 2.0)).rgb
    + 2.0 * (texture(uSource, vUv + vec2(-h.x, h.y)).rgb + texture(uSource, vUv + h).rgb
    + texture(uSource, vUv + vec2(h.x, -h.y)).rgb + texture(uSource, vUv - h).rgb);
  outColor = vec4(s / 12.0, 1.0);
}`;

const SEA = `
uniform vec4 uOptics; // near, far, hệ số nhòe (điểm ảnh cho 100% nhòe), c của nước
// Nước ở giữa làm nhòe bao nhiêu, 0 tới 1
float seaHaze(highp sampler2D depth, vec2 uv) {
  float z = uOptics.x * uOptics.y / (uOptics.y - texture(depth, uv).r * (uOptics.y - uOptics.x));
  return 1.0 - exp(-uOptics.w * z * z / (z + 4.0));
}`;

// Ảnh 1/2 độ phân giải, nhân sẵn trọng số nhòe (a) để lượt cuối khỏi đọc lại độ sâu của từng mẫu
export const SEA_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform highp sampler2D uDepth;
${SEA}
void main() {
  float w = seaHaze(uDepth, vUv);
  outColor = vec4(texture(uSource, vUv).rgb, 1.0) * (w * w);
}`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
${IGN}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource, uBloom, uSea;
uniform highp sampler2D uDepth;
${SEA}
const vec2 SEA_TAPS[4] = vec2[4](vec2(0.921, 0.389), vec2(-0.389, 0.921), vec2(-0.921, -0.389), vec2(0.389, -0.921));
uniform vec4 uGrade; // exposure, bloom, vignette, thời gian
// ACES của Stephen Hill, cùng đường cong three.js dùng để so sánh công bằng
vec3 aces(vec3 c) {
  c = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081);
  c = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c;
  // Xanh ngoài gam màn hình cho kênh đỏ âm. Kéo về phía xám cùng độ sáng thay vì cắt cụt, để còn phân biệt được sắc nước
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), m = min(c.r, min(c.g, c.b)) / max(l, 1e-4);
  float k = (1.0 - 0.5 * (m + sqrt(m * m + 0.0025))) / max(1.0 - m, 1e-3);
  return clamp(m < 0.9 ? mix(vec3(l), c, k) : c, 0.0, 1.0);
}
// Ánh sáng tán xạ hẹp về trước vẫn tới mắt nhưng lệch góc. Bốn mẫu từ ảnh 1/2 của SEA_FS, mẫu nào cũng chỉ góp theo
// độ nhòe của CHÍNH nó, nên vật gần luôn nét và không lem ra nền
vec3 seaBlur(vec2 uv) {
  vec3 c = texture(uSource, uv).rgb;
  float w0 = seaHaze(uDepth, uv);
  if (w0 < 0.15) return c;
  // Ảnh 1/2 tự nó đã nhòe khoảng 1 điểm ảnh: trừ phần đó khỏi bán kính, màn hình nhỏ thì bớt cả trọng số
  float want = 0.65 * uOptics.z * uOptics.z * w0 * w0, far = max(want - 0.7, 0.0), weight = 1.5 * (want + 0.3) / (far + 1.0);
  vec2 px = sqrt(far) / vec2(textureSize(uSource, 0));
  float keep = 1.85 / (w0 * w0);
  vec4 sum = vec4(c, 1.0);
  for (int i = 0; i < 4; i++) {
    vec4 s = texture(uSea, uv + SEA_TAPS[i] * px);
    sum += s * (weight * clamp(s.a * keep - 0.67, 0.0, 1.0)); // mẫu ít nhòe hơn hẳn điểm đang tô thì bỏ
  }
  return sum.rgb / sum.a;
}
void main() {
  vec3 c = (uOptics.w > 0.0 ? seaBlur(vUv) : texture(uSource, vUv).rgb) + texture(uBloom, vUv).rgb * uGrade.y;
  vec2 q = vUv - 0.5;
  c = aces(c * uGrade.x);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)) * (1.0 - uGrade.z * dot(q, q));
  // Nhiễu nửa mức màu để dải nước chuyển mượt, không bị sọc
  c += (ign(gl_FragCoord.xy + fract(uGrade.w) * 61.0) - 0.5) / 255.0 * 1.5;
  outColor = vec4(c, 1.0);
}`;
