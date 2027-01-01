import * as THREE from 'three'
import type { ShaderPatch } from '../engine/water'

// Râu tôm là dấu hiệu để người chơi tìm ra hang, nên phải chìa ra trước và không biến mất khi ở xa.

/** Roi râu của cả tôm hùm xanh lẫn tôm hùm bông */
const WHIP = /^(ant[234]|whip[2-8])_[LR]$/

/** Đánh dấu đỉnh thuộc râu để shader làm dày */
export function markAntennae(mesh: THREE.SkinnedMesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes
  const isFlagellum = mesh.skeleton.bones.map((bone) => WHIP.test(bone.name))
  const marks = new Float32Array(skinIndex.count)
  for (let i = 0; i < marks.length; i++) {
    for (let k = 0; k < 4; k++) if (isFlagellum[skinIndex.getComponent(i, k)]) marks[i] += skinWeight.getComponent(i, k)
  }
  mesh.geometry.setAttribute('aAntenna', new THREE.BufferAttribute(marks, 1))
}

/** Càng xa râu càng dày và nhạt màu, có khoang sẫm để nổi trên cả nền tối lẫn cát sáng, giữ bề ngang chừng ba điểm ảnh */
export const antennaPatch: ShaderPatch = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aAntenna;\nvarying float vAntenna;\nvarying float vAlong;')
    .replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      float antennaFar = clamp(distance(cameraPosition, modelMatrix[3].xyz) - 1.0, 0.0, 9.0);
      transformed += normal * aAntenna * antennaFar * 0.0028;
      vAlong = length(position);
      vAntenna = aAntenna * smoothstep(0.0, 2.5, antennaFar);`,
    )
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vAntenna;\nvarying float vAlong;')
    .replace(
      '#include <map_fragment>',
      /* glsl */ `#include <map_fragment>
      vec3 antennaColor = mix(vec3(0.16, 0.13, 0.1), vec3(0.95, 0.88, 0.72), smoothstep(0.12, 0.2, fract(vAlong * 9.0)));
      diffuseColor.rgb = mix(diffuseColor.rgb, antennaColor, vAntenna * 0.9);`,
    )
    // râu trong mờ, hứng sáng từ cửa hang nên không chìm hẳn vào bóng
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += antennaColor * vAntenna * 0.28;')
}
