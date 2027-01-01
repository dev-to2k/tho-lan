import * as THREE from 'three'

// San hô nhìn gần có từng nụ polyp, đầu nhánh non sáng hơn gốc. Tính trong shader, không thêm ảnh.
const POLYP_GLSL = /* glsl */ `
varying float vTip;
vec3 plHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// 1 ở tâm nụ, 0 ở rãnh giữa các nụ
float polyp(vec3 p) {
  vec3 cell = floor(p - 0.5), f = p - cell;
  float best = 1.0;
  for (int i = 0; i < 8; i++) {
    vec3 o = vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    vec3 d = o + 0.25 + 0.5 * plHash(cell + o) - f;
    best = min(best, dot(d, d));
  }
  return 1.0 - smoothstep(0.02, 0.32, best);
}
`

/** height: chiều cao model gốc, mét; tip: đầu nhánh sáng hơn gốc bao nhiêu; buds: có vẽ từng nụ khi nhìn gần không;
 * bounce: cát hắt sáng mặt dưới tán; foot: độ sáng còn lại ở chân, chỗ chạm đá */
export function growPolyps(material: THREE.Material, height: number, tip: number, buds: boolean, bounce = 0, foot = 0.62) {
  const { onBeforeCompile, customProgramCacheKey } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vTip;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTip = clamp(position.y / ${height.toFixed(3)}, 0.0, 1.0);`)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${POLYP_GLSL}\nvoid main() {`).replace(
      '#include <lights_physical_fragment>',
      /* glsl */ `diffuseColor.rgb *= mix(${foot.toFixed(2)}, 1.0, smoothstep(0.0, 0.5, vTip)) + ${tip.toFixed(2)} * vTip * vTip * vTip;
      // cát sáng hắt lên mặt dưới của tán
      diffuseColor.rgb *= 1.0 + ${bounce.toFixed(2)} * smoothstep(0.1, 0.8, -inverseTransformDirection(normal, viewMatrix).y);
      float plNear = ${buds ? '1.0 - smoothstep(0.9, 2.0, distance(vWPos, cameraPosition))' : '0.0'};
      if (plNear > 0.0) {
        float bud = polyp(vWPos * 95.0 + 0.7 * sin(vWPos.yzx * 83.0) + 0.5 * sin(vWPos.zxy * 131.0));
        diffuseColor.rgb *= mix(1.0, 0.62 + 0.62 * bud, plNear);
        vec3 budSlope = vec3(dFdx(bud), dFdy(bud), 0.0);
        normal = normalize(normal - budSlope * 0.9 * plNear);
      }
      #include <lights_physical_fragment>`,
    )
  }
  material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-polyp${height.toFixed(3)}-${tip}-${buds}-${bounce}-${foot}`
}
