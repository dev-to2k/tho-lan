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

/** Ngoài 1 m râu to thêm rất ít cho khỏi mất hút, tối đa 2 mm. Màu giữ nguyên của texture */
export const antennaPatch: ShaderPatch = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aAntenna;')
    .replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      transformed += normal * aAntenna * clamp(distance(cameraPosition, modelMatrix[3].xyz) - 1.0, 0.0, 3.0) * 0.0007;`,
    )
}
