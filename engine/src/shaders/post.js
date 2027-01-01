// Hậu kỳ: bóng tiếp xúc (AO) + tia nắng ở nửa độ phân giải, bloom, tone mapping.
import { WATER_GLSL } from '../water.js';
import { IGN } from './common.js';

const DEPTH = `
uniform highp sampler2D uDepth;
uniform mat4 uInvViewProjection;
vec3 worldAt(vec2 uv, float z) {
  vec4 p = uInvViewProjection * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
uniform vec2 uNearFar;
float linearDepth(float z) {
  return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - (z * 2.0 - 1.0) * (uNearFar.y - uNearFar.x));
}`;

// rgb: ánh sáng cộng thêm, a: phần AO nhân vào
export const ATMOSPHERE_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${WATER_GLSL}
${DEPTH}
// 16 giá trị rải đều trong ô 4x4, nên làm mờ 4x4 là hết sạch hạt
float bayer(ivec2 p) {
  p &= 3;
  int x = p.x ^ p.y, y = p.y;
  return (float(((x & 1) << 3) | ((y & 1) << 2) | (x & 2) | ((y & 2) >> 1)) + 0.5) / 16.0;
}
in vec2 vUv;
out vec4 outColor;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform vec3 uShadowInfo;
uniform vec3 uProjInfo; // tỉ lệ ngang, tỉ lệ dọc của projection, cường độ tia

float ambientOcclusion(vec3 p, float viewZ, float noise) {
  vec2 px = 1.0 / vec2(textureSize(uDepth, 0));
  // Pháp tuyến dựng từ depth: chọn phía lệch ít hơn để không vẹo ở mép vật
  float zl = texture(uDepth, vUv - vec2(px.x, 0.0)).r, zr = texture(uDepth, vUv + vec2(px.x, 0.0)).r;
  float zd = texture(uDepth, vUv - vec2(0.0, px.y)).r, zu = texture(uDepth, vUv + vec2(0.0, px.y)).r;
  float z = texture(uDepth, vUv).r;
  vec3 dx = abs(zl - z) < abs(zr - z) ? p - worldAt(vUv - vec2(px.x, 0.0), zl) : worldAt(vUv + vec2(px.x, 0.0), zr) - p;
  vec3 dy = abs(zd - z) < abs(zu - z) ? p - worldAt(vUv - vec2(0.0, px.y), zd) : worldAt(vUv + vec2(0.0, px.y), zu) - p;
  vec3 n = normalize(cross(dx, dy));
  float radius = 0.6, sum = 0.0;
  vec2 r = min(uProjInfo.xy * 0.5 * radius / viewZ, vec2(0.2));
  for (int i = 0; i < AO_TAPS; i++) {
    float t = (float(i) + noise) / float(AO_TAPS);
    float th = (float(i) + noise) * 2.399963 + noise * 6.2831853;
    vec2 uv = vUv + vec2(cos(th), sin(th)) * r * t;
    if (uv != clamp(uv, 0.0, 1.0)) continue;
    vec3 v = worldAt(uv, texture(uDepth, uv).r) - p;
    float vv = dot(v, v), vn = dot(v, n) - 0.012 * viewZ * 0.25;
    float f = max(1.0 - vv / (radius * radius), 0.0);
    sum += f * f * max(vn, 0.0) / (sqrt(vv) + 0.02);
  }
  return clamp(1.0 - sum * 2.6 / float(AO_TAPS), 0.0, 1.0);
}

void main() {
  float z = texture(uDepth, vUv).r;
  vec3 p = worldAt(vUv, z);
  vec3 ray = p - uEye;
  float dist = length(ray);
  vec3 dir = ray / dist;
  float noise = bayer(ivec2(gl_FragCoord.xy));
  float ao = 1.0;
  if (z < 1.0 && dist < 25.0) {
    ao = ambientOcclusion(p, linearDepth(z), noise);
    // Nước giữa mắt và vật không bị AO làm tối
    ao = mix(1.0, ao, dot(waterTransmit(dist), vec3(0.2, 0.5, 0.3)));
  }
  vec3 glow = vec3(0.0);
  if (uEye.y < 0.0) {
    float maxD = min(dist, 22.0);
    if (dir.y > 0.0) maxD = min(maxD, -uEye.y / dir.y);
    float mu = max(dot(dir, uSunDir), 0.0);
    float phase = 0.35 + 1.4 * pow(mu, 4.0);
    float stepLen = maxD / float(RAY_STEPS);
    vec3 k = uWaterC - uWaterKd * dir.y;
    for (int i = 0; i < RAY_STEPS; i++) {
      float t = (float(i) + noise) * stepLen;
      vec3 q = uEye + dir * t;
      float depth = -q.y;
      // Trên đường đi của nắng, chỗ hội tụ sáng hơn trung bình thành tia
      vec2 uv = q.xz + uSunDir.xz / uSunDir.y * depth;
      float a = causticsTex(uv * 0.11 + vec2(0.008, 0.005) * uTime, 3.2).g;
      float b = causticsTex(mat2(0.8, 0.6, -0.6, 0.8) * uv * 0.085 - vec2(0.006, 0.009) * uTime, 3.2).g;
      float beam = min(a, b) * 1.45 - 1.0;
      if (uShadowInfo.z > 0.5) {
        vec3 s = (uShadowMatrix * vec4(q, 1.0)).xyz;
        if (all(lessThan(abs(s - 0.5), vec3(0.5)))) beam = mix(-0.75, beam, texture(uShadow, s));
      }
      vec3 w = uWaterColor * uWaterC * exp(uWaterKd * min(uEye.y, 0.0)) * exp(-k * t);
      glow += w * beam * phase * uProjInfo.z * smoothstep(0.0, 3.0, t) * exp(-depth / 14.0) * stepLen;
      for (int s = 0; s < uSpotCount; s++) {
        vec3 L;
        glow += spotAt(s, q, L) * waterTransmit(t) * vec3(0.0004, 0.0006, 0.0006) * smoothstep(0.2, 1.6, t) * stepLen;
      }
    }
  }
  // Tắt dần khi mắt lên gần mặt nước, không bật tắt đột ngột
  outColor = vec4(glow * smoothstep(0.0, 0.6, -uEye.y), ao);
}`;

// Lấy 4 mẫu quanh điểm, bỏ mẫu lệch độ sâu để không lem viền. Chạy hai lần:
// OFFSET 1, CENTER 0.5: làm mờ 4x4 ở nửa độ phân giải. OFFSET 0.5, CENTER 0: phóng lên và trộn vào ảnh.
export const ATMOSPHERE_BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform highp sampler2D uDepth;
uniform vec2 uNearFar;
float lin(vec2 uv) {
  float z = texture(uDepth, uv).r;
  return uNearFar.x * uNearFar.y / (uNearFar.y - z * (uNearFar.y - uNearFar.x));
}
void main() {
  vec2 px = 1.0 / vec2(textureSize(uSource, 0));
  float d = lin(vUv), wsum = 0.0;
  vec4 sum = vec4(0.0);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec2 uv = vUv + ((vec2(x, y) * 2.0 - 1.0) * float(OFFSET) + float(CENTER)) * px;
    float w = 1.0 / (0.05 + max(abs(lin(uv) - d) / d - 0.02, 0.0));
    sum += texture(uSource, uv) * w;
    wsum += w;
  }
  outColor = sum / wsum;
}`;

export const BLOOM_DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform float uThreshold;
vec3 tap(vec2 o) {
  vec3 c = texture(uSource, vUv + o / vec2(textureSize(uSource, 0))).rgb;
  float l = max(c.r, max(c.g, c.b));
  c *= max(l - uThreshold, 0.0) / max(l, 1e-4);
  return c / (1.0 + (uThreshold > 0.0 ? l * 0.1 : 0.0)); // chặn đốm sáng nhấp nháy
}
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

export const COMPOSITE_FS = `#version 300 es
precision highp float;
${IGN}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource, uBloom;
uniform vec4 uGrade; // exposure, bloom, vignette, thời gian
// ACES của Stephen Hill, cùng đường cong three.js dùng để so sánh công bằng
vec3 aces(vec3 c) {
  c = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
void main() {
  vec3 c = texture(uSource, vUv).rgb + texture(uBloom, vUv).rgb * uGrade.y;
  vec2 q = vUv - 0.5;
  c *= uGrade.x * (1.0 - uGrade.z * smoothstep(0.1, 0.55, dot(q, q)));
  c = aces(c);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // Nhiễu nửa mức màu để dải nước chuyển mượt, không bị sọc
  c += (ign(gl_FragCoord.xy + fract(uGrade.w) * 61.0) - 0.5) / 255.0 * 1.5;
  outColor = vec4(c, 1.0);
}`;
