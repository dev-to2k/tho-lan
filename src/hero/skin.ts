import * as THREE from 'three'

// Lớp sống trên đá: tảo ô liu mặt trên, san hô vỏ hồng tím mặt bên, hải miên cam dưới mái.
// Chỉ đổi màu và độ nhám trong shader, không thêm ảnh hay tam giác.
const SKIN_GLSL = /* glsl */ `
float skHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(
    mix(mix(skHash(i), skHash(i + e.yxx), f.x), mix(skHash(i + e.xyx), skHash(i + e.yyx), f.x), f.y),
    mix(mix(skHash(i + e.xxy), skHash(i + e.yxy), f.x), mix(skHash(i + e.xyy), skHash(i + e.yyy), f.x), f.y), f.z);
}
// back: 0 ở mặt tiền quanh cửa hang, 1 ở sườn và lưng
vec3 reefSkin(vec3 rock, vec3 p, vec3 n, float back) {
  // mặt đáy của đá nhỏ không có ảnh, để nguyên là thành mảng đen
  rock = mix(vec3(0.2, 0.17, 0.12), rock, smoothstep(0.012, 0.05, dot(rock, vec3(0.333))));
  float lum = dot(rock, vec3(0.3, 0.5, 0.2));
  float big = skNoise(p * 2.1), mid = skNoise(p * 6.7 + 3.0), fine = skNoise(p * 31.0 + 9.0);
  float edge = (mid - 0.5) * 0.5 + (fine - 0.5) * 0.3;
  vec3 c = rock * vec3(0.95, 0.8, 0.64);
  float turf = smoothstep(0.35, 0.6, big + edge + n.y * 0.22);
  c = mix(c, vec3(0.25, 0.20, 0.11) * (lum * 2.6 + 0.2) * (0.7 + 0.6 * fine), turf * 0.75);
  float coralline = smoothstep(0.62, 0.74, skNoise(p * 3.3 + 21.0) + edge * 0.9 + back * 0.06);
  c = mix(c, vec3(0.46, 0.2, 0.27) * (lum * 1.9 + 0.25), coralline * mix(0.38, 0.62, back));
  float sponge = smoothstep(0.66, 0.72, skNoise(p * 4.1 + 47.0) + edge * 0.5) * smoothstep(0.35, -0.25, n.y);
  c = mix(c, vec3(0.66, 0.28, 0.1) * (lum * 1.6 + 0.55), sponge * 0.53);
  float rust = smoothstep(0.6, 0.72, skNoise(p * 2.7 + 71.0) + edge * 0.8) * back;
  c = mix(c, vec3(0.36, 0.16, 0.07) * (lum * 2.0 + 0.25), rust * 0.55);
  float pale = smoothstep(0.74, 0.8, skNoise(p * 17.0 + 5.0) * 0.6 + fine * 0.4);
  // chặn trần độ sáng của đá, để vân nắng không cháy trắng
  return min(mix(c, vec3(0.52, 0.46, 0.36), pale * 0.2), vec3(0.42, 0.38, 0.32));
}
`

export function growSkin(material: THREE.Material) {
  const { onBeforeCompile, customProgramCacheKey } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${SKIN_GLSL}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', 'diffuseColor.rgb = reefSkin(diffuseColor.rgb, vWPos, inverseTransformDirection(normal, viewMatrix), backOfReef(vWPos));\n#include <lights_physical_fragment>')
      // cát trắng hắt ánh xanh lên sườn và mặt dưới đá: chỗ khuất nắng vẫn thấy hình khối
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.09, 0.16, 0.16) * (0.5 - 0.5 * inverseTransformDirection(normal, viewMatrix).y) * openness(vWPos);')
  }
  material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-skin`
}
