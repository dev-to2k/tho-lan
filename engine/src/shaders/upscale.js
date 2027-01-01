// Phóng một khung đã lên màu: nhân Lanczos 12 điểm, xoay và kéo dài theo cạnh (toán của FSR 1, AMD), chặn viền sáng.
export const SPATIAL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform float uSharp;
ivec2 top;
vec3 at(ivec2 p) { return texelFetch(uSource, clamp(p, ivec2(0), top), 0).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.25, 0.5, 0.25)); }
vec2 dir;
float len;
// c: điểm giữa, bốn điểm trái phải dưới trên
void edge(float w, float l, float r, float d, float u, float c) {
  vec2 g = vec2(r - l, u - d);
  vec2 k = clamp(abs(g) / max(max(abs(vec2(r, u) - c), abs(c - vec2(l, d))), 1e-4), 0.0, 1.0);
  dir += g * w;
  len += dot(k * k, vec2(w));
}
vec3 sum;
float wsum;
vec2 stretch;
float lob;
void tap(vec2 o, vec3 c) {
  vec2 v = vec2(dot(o, dir), dot(o, vec2(-dir.y, dir.x))) * stretch;
  float d2 = min(dot(v, v), 1.0 / lob);
  float a = 0.4 * d2 - 1.0, b = lob * d2 - 1.0;
  float w = (1.5625 * a * a - 0.5625) * b * b;
  sum += c * w; wsum += w;
}
void main() {
  ivec2 size = textureSize(uSource, 0);
  top = size - 1;
  vec2 p = vUv * vec2(size) - 0.5, f = fract(p);
  ivec2 i = ivec2(floor(p));
  vec3 b0 = at(i + ivec2(0, -1)), c0 = at(i + ivec2(1, -1)), e0 = at(i + ivec2(-1, 0)), f0 = at(i), g0 = at(i + ivec2(1, 0)), h0 = at(i + ivec2(2, 0));
  vec3 i0 = at(i + ivec2(-1, 1)), j0 = at(i + ivec2(0, 1)), k0 = at(i + 1), l0 = at(i + ivec2(2, 1)), n0 = at(i + ivec2(0, 2)), o0 = at(i + ivec2(1, 2));
  float lf = luma(f0), lg = luma(g0), lj = luma(j0), lk = luma(k0);
  dir = vec2(0.0); len = 0.0;
  edge((1.0 - f.x) * (1.0 - f.y), luma(e0), lg, luma(b0), lj, lf);
  edge(f.x * (1.0 - f.y), lf, luma(h0), luma(c0), lk, lg);
  edge((1.0 - f.x) * f.y, luma(i0), lk, lf, luma(n0), lj);
  edge(f.x * f.y, lj, luma(l0), lg, luma(o0), lk);
  float dd = dot(dir, dir);
  dir = dd < 1e-6 ? vec2(1.0, 0.0) : dir * inversesqrt(dd);
  len = len * len * 0.25;
  stretch = vec2(1.0 + (1.0 / max(abs(dir.x), abs(dir.y)) - 1.0) * len, 1.0 - 0.5 * len);
  lob = 0.5 - 0.29 * len;
  sum = vec3(0.0); wsum = 0.0;
  tap(vec2(0, -1) - f, b0); tap(vec2(1, -1) - f, c0); tap(vec2(-1, 0) - f, e0); tap(-f, f0);
  tap(vec2(1, 0) - f, g0); tap(vec2(2, 0) - f, h0); tap(vec2(-1, 1) - f, i0); tap(vec2(0, 1) - f, j0);
  tap(1.0 - f, k0); tap(vec2(2, 1) - f, l0); tap(vec2(0, 2) - f, n0); tap(vec2(1, 2) - f, o0);
  vec3 c = sum / wsum;
  // Làm nét bằng chính 12 điểm đã đọc, khỏi thêm một lượt vẽ
  vec3 around = (b0 + c0 + e0 + h0 + i0 + l0 + n0 + o0 + f0 + g0 + j0 + k0) / 12.0;
  c += (c - around) * uSharp;
  outColor = vec4(clamp(c, min(min(f0, g0), min(j0, k0)), max(max(f0, g0), max(j0, k0))), 1.0);
}`;
