// Mảnh GLSL dùng chung.
export const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
}`;

/** Nhiễu xen kẽ theo điểm ảnh: làm mờ 4x4 là hết hạt. */
export const IGN = `
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
