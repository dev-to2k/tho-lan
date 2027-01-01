import * as THREE from 'three'
import type { ShaderPatch } from '../engine/water'

// Râu tôm là dấu hiệu để người chơi tìm ra hang, nên phải chìa ra trước và không biến mất khi ở xa.

const FLAGELLUM = /^ant([234])_([LR])$/
/** Roi râu của cả tôm hùm xanh lẫn tôm hùm bông */
const WHIP = /^(ant[234]|whip[2-8])_[LR]$/
/** Bẻ râu vào trong, radian mỗi đốt, để chĩa ra trước thay vì xòe ngang */
const STRAIGHTEN: Record<string, number> = { '2': 0.1, '3': 0.45, '4': 0.5 }
/** Biên độ quơ thêm trong clip idle */
const SWAY = 0.16

/** Ngóc râu lên khỏi gờ cát trước hang, radian */
const LIFT = 0.28

const UP = new THREE.Vector3(0, 1, 0)
const RIGHT = new THREE.Vector3(1, 0, 0)

/** Chỉnh thẳng râu và cho quơ nhẹ, sửa trên bản sao của clip */
export function poseAntennae(clips: THREE.AnimationClip[]) {
  const turn = new THREE.Quaternion()
  const key = new THREE.Quaternion()
  const lift = new THREE.Quaternion().setFromAxisAngle(RIGHT, -LIFT)
  return clips.map((source) => {
    const clip = source.clone()
    clip.tracks.forEach((track) => {
      const [bone, property] = track.name.split('.')
      const match = FLAGELLUM.exec(bone)
      if (!match || property !== 'quaternion') return
      const side = match[2] === 'L' ? 1 : -1
      const sway = clip.name === 'idle' ? SWAY : 0
      track.times.forEach((time, i) => {
        const phase = (time / clip.duration) * Math.PI * 2 + side * 0.9 - Number(match[1]) * 0.5
        turn.setFromAxisAngle(UP, -side * STRAIGHTEN[match[1]] + sway * Math.sin(phase))
        if (match[1] === '2') turn.multiply(lift)
        key.fromArray(track.values, i * 4).premultiply(turn).toArray(track.values, i * 4)
      })
    })
    return clip
  })
}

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
      vAntenna = aAntenna * (0.35 + 0.65 * smoothstep(0.0, 2.5, antennaFar));`,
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
