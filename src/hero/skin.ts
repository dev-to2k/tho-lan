import * as THREE from 'three'

const NOISE_GLSL = /* glsl */ `
float skHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(
    mix(mix(skHash(i), skHash(i + e.yxx), f.x), mix(skHash(i + e.xyx), skHash(i + e.yyx), f.x), f.y),
    mix(mix(skHash(i + e.xxy), skHash(i + e.yxy), f.x), mix(skHash(i + e.xyy), skHash(i + e.yyy), f.x), f.y), f.z);
}
`

const RELIEF_GLSL = /* glsl */ `
vec3 skHash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// Ô tế bào: có ô là bướu (dương), có ô là lỗ rỗ (âm). w: độ cao từ -1 tới 1, xyz: độ dốc.
// Độ dốc tính thẳng bằng công thức: lấy dFdx thì gờ vỡ thành ô vuông 2x2 điểm ảnh
vec4 knobs(vec3 p) {
  vec3 cell = floor(p - 0.5), f = p - cell, toward = vec3(0.0);
  float best = 1.0, kind = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 o = vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    vec3 h = skHash3(cell + o);
    vec3 d = o + 0.25 + 0.5 * h - f;
    float far = dot(d, d);
    if (far < best) { best = far; kind = h.x; toward = d; }
  }
  float t = clamp(best / 0.3, 0.0, 1.0);
  return vec4(toward * 40.0 * t * (1.0 - t), 1.0 - t * t * (3.0 - 2.0 * t)) * (kind < 0.42 ? -1.0 : 0.7);
}
// Gờ nổi của đá, dí sát vẫn sắc, không nhòe như ảnh: hốc cỡ 12 cm, bướu cỡ 5 cm, lỗ cỡ 1,5 cm
void addRelief(vec3 p, float eye, inout vec3 color, inout vec3 n) {
  float large = 1.0 - smoothstep(4.0, 8.0, eye), small = 1.0 - smoothstep(1.8, 3.8, eye);
  vec3 bent = p + 0.035 * vec3(skNoise(p * 14.0), skNoise(p * 14.0 + 40.0), skNoise(p * 14.0 + 80.0));
  vec3 slope = vec3(0.0);
  float shade = 1.0;
  float wide = 1.0 - smoothstep(6.0, 12.0, eye);
  // lỗ rỗ mọc thành cụm, chỗ dày chỗ thưa, không rải đều như chấm bi
  float grit = smoothstep(4.8, 2.6, eye);
  float crowd = smoothstep(0.38, 0.62, skNoise(p * 5.3 + 13.0));
  large *= mix(1.0, mix(0.25, 1.0, crowd), grit); small *= mix(1.0, mix(1.0, 0.45, crowd), grit);
  // hạt đá tính trong không gian ba chiều nên không bao giờ bị kéo thành sọc như ảnh trải
  if (grit > 0.0) {
    float coarse = skNoise(bent * 23.0), middle = skNoise(bent * 57.0 + 7.0), fine = skNoise(bent * 141.0 + 3.0);
    float speck = coarse * 0.4 + middle * 0.34 + fine * 0.26;
    shade += grit * 0.35 * (smoothstep(0.36, 0.64, speck) - 0.52);
    color = mix(color, color * vec3(0.8, 0.84, 0.82), grit * smoothstep(0.55, 0.42, coarse));
  }
  if (wide > 0.0) { vec4 k = knobs(bent * 8.0 + 5.0) * wide; slope += k.xyz * 0.14; shade += 0.3 * min(k.w, 0.3); }
  if (large > 0.0) { vec4 k = knobs(bent * 19.0) * large; slope += k.xyz * 0.15; shade += 0.62 * k.w; }
  if (small > 0.0) { vec4 k = knobs(bent * 64.0 + 11.0) * small; slope += k.xyz * 0.16; shade += 0.45 * k.w; }
  vec3 world = inverseTransformDirection(n, viewMatrix);
  slope -= world * dot(slope, world);
  n = normalize((viewMatrix * vec4(world - slope, 0.0)).xyz);
  // lỗ tối, đỉnh bướu sáng
  color *= clamp(shade, 0.25, 1.35);
}
`

const RELIEF_CALL = 'addRelief(vWPos, distance(vWPos, cameraPosition), diffuseColor.rgb, normal);'

// Lớp sống trên đá: tảo ô liu mặt trên, san hô vỏ hồng tím mặt bên, hải miên cam dưới mái.
// Chỉ đổi màu và độ nhám trong shader, không thêm ảnh hay tam giác.
const SKIN_GLSL = /* glsl */ `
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
      .replace('void main() {', `${NOISE_GLSL}${RELIEF_GLSL}${SKIN_GLSL}\nvoid main() {`)
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
        diffuseColor.rgb = reefSkin(diffuseColor.rgb, vWPos, inverseTransformDirection(normal, viewMatrix), backOfReef(vWPos));
        ${RELIEF_CALL}
        #include <lights_physical_fragment>`,
      )
      // cát trắng hắt ánh xanh lên sườn và mặt dưới đá: chỗ khuất nắng vẫn thấy hình khối
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.09, 0.16, 0.16) * (0.5 - 0.5 * inverseTransformDirection(normal, viewMatrix).y) * openness(vWPos);\n// vệt nắng dồn vào một chỗ thì cháy trắng, mất hết vân đá: nén phần quá sáng\nfloat hot = max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b));\nreflectedLight.directDiffuse *= hot > 0.42 ? (0.42 + (hot - 0.42) / (1.0 + 2.5 * (hot - 0.42))) / hot : 1.0;')
  }
  material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-skin7`
}

/** Mảng bám mỏng gồ lên lõm xuống cùng nhịp với đá bên dưới, không còn như miếng dán phẳng */
export function growRelief(material: THREE.Material) {
  const { onBeforeCompile, customProgramCacheKey } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${NOISE_GLSL}${RELIEF_GLSL}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `${RELIEF_CALL}\n#include <lights_physical_fragment>`)
  }
  material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-relief6`
}
