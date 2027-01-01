import * as THREE from 'three'
import type { ShaderPatch } from '../engine/water'

// Ánh sáng hang: không cần dò tia, tính thẳng bằng công thức cho từng điểm ảnh.
// 1. Nước trong hang không có nắng nên không sáng lên, nhìn vào thấy tối và sâu.
// 2. Càng vào trong càng ít ánh sáng trời.
// 3. Cát nắng trước cửa hắt sáng ấm lên trần hang và bụng con vật.

export interface Grotto {
  /** giữa cửa hang, ngang mặt cát */
  position: THREE.Vector3
  yaw: number
  /** lòng hang: ngang, cao, sâu */
  size: THREE.Vector3
}

const uniforms = {
  uGrotto: { value: new THREE.Matrix4() },
  uGrottoSize: { value: new THREE.Vector3(1, 0.5, 1) },
  /** diện tích mảng cát nắng trước cửa, mét vuông */
  uSandPatch: { value: 0.9 },
  uSandGlow: { value: new THREE.Vector3(2.9, 2.5, 1.9) },
}

export function setGrotto({ position, yaw, size }: Grotto) {
  uniforms.uGrotto.value.makeRotationY(yaw).setPosition(position).invert()
  uniforms.uGrottoSize.value.copy(size)
}

const GROTTO_GLSL = /* glsl */ `
uniform mat4 uGrotto;
uniform vec3 uGrottoSize;
uniform float uSandPatch;
uniform vec3 uSandGlow;

vec3 inGrotto(vec3 p) { return (uGrotto * vec4(p, 1.0)).xyz; }

// 1 là ngoài trời, gần 0 là cuối hang
float openness(vec3 p) {
  vec3 q = inGrotto(p);
  float side = smoothstep(0.62, 0.48, abs(q.x) / uGrottoSize.x) * smoothstep(1.3, 1.0, q.y / uGrottoSize.y);
  float deep = smoothstep(0.12, -0.85, q.z / uGrottoSize.z) * smoothstep(-1.5, -1.15, q.z / uGrottoSize.z);
  return 1.0 - 0.8 * side * deep;
}

// 0 ở mặt tiền quanh cửa hang gần nhất, 1 ở sườn, lưng và các khối khác
float backOfReef(vec3 p) {
  vec3 q = inGrotto(p);
  return smoothstep(1.2, 2.6, max(abs(q.x), abs(q.z)));
}

// Sáng hắt từ mảng cát nắng nằm ngửa trước cửa hang
vec3 sandBounce(vec3 p, vec3 n) {
  vec3 q = inGrotto(p);
  vec3 toSand = vec3(clamp(q.x, -0.35, 0.35), 0.0, 0.3) - q;
  float r2 = dot(toSand, toSand);
  vec3 l = toSand * inversesqrt(max(r2, 1e-4));
  vec3 nl = mat3(uGrotto) * n;
  float facing = max(dot(nl, l) * 0.75 + 0.25, 0.0);
  return uSandGlow * uSandPatch * facing * max(-l.y, 0.0) / (3.1416 * r2 + uSandPatch);
}

// Đoạn đường tia nhìn đi trong lòng hang: x là chỗ vào, y là chỗ ra
vec2 grottoSpan(vec3 cam, vec3 dir, float d) {
  vec3 o = inGrotto(cam) - vec3(0.0, uGrottoSize.y * 0.5, -uGrottoSize.z * 0.62);
  vec3 v = mat3(uGrotto) * dir;
  vec3 h = uGrottoSize * vec3(0.55, 0.6, 0.55);
  vec3 a = (-h - o) / v;
  vec3 b = (h - o) / v;
  vec3 lo = min(a, b);
  vec3 hi = max(a, b);
  float enter = clamp(max(max(lo.x, lo.y), lo.z), 0.0, d);
  float leave = clamp(min(min(hi.x, hi.y), hi.z), 0.0, d);
  return vec2(enter, max(enter, leave));
}

// Như applyWaterColumn, rồi trừ phần sáng mà nước trong lòng hang đáng lẽ góp vào
vec3 applyGrottoWater(vec3 color, vec3 cam, vec3 p) {
  float d = waterPath(cam, p);
  vec3 dir = normalize(p - cam);
  vec2 span = grottoSpan(cam, dir, d) * d / (d + 4.0);
  float fromY = min(cam.y, 0.0);
  return applyWaterColumn(color, cam, p) - (scatter(fromY, dir, span.y) - scatter(fromY, dir, span.x)) * 0.62;
}
`

function swap(source: string, from: string, to: string) {
  if (!source.includes(from)) throw new Error(`water.ts đổi shader, grotto không tìm thấy: ${from}`)
  return source.replace(from, to)
}

const patchGrotto: ShaderPatch = (shader) => {
  Object.assign(shader.uniforms, uniforms)
  let fragment = swap(shader.fragmentShader, 'void main() {', `${GROTTO_GLSL}\nvoid main() {`)
  fragment = swap(
    fragment,
    'vec3 uwAmb = uwDown *',
    `float open = openness(vWPos);
    reflectedLight.directDiffuse *= open * open;
    reflectedLight.directSpecular *= open * open;
    vec3 uwAmb = uwDown * open *`,
  )
  fragment = swap(fragment, ' * uCausticGain) * uwAmb;', ' * uCausticGain) * uwAmb + sandBounce(vWPos, uwN) * uwDown;')
  fragment = swap(fragment, 'radiance *= uwDown;', 'radiance *= uwDown * open;')
  shader.fragmentShader = swap(fragment, 'applyWaterColumn(gl_FragColor.rgb, cameraPosition, vWPos)', 'applyGrottoWater(gl_FragColor.rgb, cameraPosition, vWPos)')
}

/** Thêm ánh sáng hang vào vật liệu đã qua underwater() */
export function inGrotto(material: THREE.Material) {
  if (material.userData.grotto) return
  material.userData.grotto = true
  const { onBeforeCompile, customProgramCacheKey } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    patchGrotto(shader)
  }
  material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-grotto`
}
