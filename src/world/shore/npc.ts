import * as THREE from 'three'
import { loadOptional } from '../../engine/assets'
import { underwater } from '../../engine/water'
import type { Quality } from '../../game/types'

const LOD_NEAR = 6 // xa hơn chừng này mét thì dùng lưới nhẹ
const ANIMATE_RANGE = 15
const FADE = 0.35
const UP = new THREE.Vector3(0, 1, 0)

/** Người có tên đứng ở bến, model riêng. Thiếu file thì trả về null. */
export async function loadNpc(id: string, quality: Quality) {
  const gltf = await loadOptional(`npc/${id}.glb`)
  if (!gltf) return null
  const root = gltf.scene
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh) meshes.push(node)
  })
  let lowest = 0
  for (const mesh of meshes) {
    mesh.frustumCulled = false
    mesh.castShadow = quality !== 'low'
    mesh.receiveShadow = true
    underwater(mesh.material as THREE.MeshStandardMaterial)
    mesh.geometry.computeBoundingBox()
    if (mesh.name.endsWith('LOD0')) lowest = Math.min(lowest, mesh.geometry.boundingBox!.min.y)
  }
  // gốc model ở hông: nâng lên cho bàn chân chạm đất
  root.position.y = -lowest

  const mixer = new THREE.AnimationMixer(root)
  const actionOf = (name: string) => mixer.clipAction(gltf.animations.find((clip) => clip.name === name) ?? gltf.animations[0])
  const stand = actionOf('stand').play()
  const talk = actionOf('talk').play().setEffectiveWeight(0)
  const head = root.getObjectByName('head')!
  /** đầu theo đúng clip, trước khi quay thêm về phía Bảy */
  const headInClip = head.quaternion.clone()
  const extraTurn = new THREE.Quaternion()
  let talking = 0

  return {
    root,
    /** turn là góc quay đầu thêm, distance là khoảng cách tới Bảy */
    update(dt: number, turn: number, isTalking: boolean, distance: number) {
      const isClose = distance < LOD_NEAR && quality !== 'low'
      for (const mesh of meshes) mesh.visible = mesh.name.endsWith('LOD0') === isClose
      if (distance > ANIMATE_RANGE) return
      const step = dt / FADE
      talking = THREE.MathUtils.clamp(talking + (isTalking ? step : -step), 0, 1)
      talk.setEffectiveWeight(talking)
      stand.setEffectiveWeight(1 - talking)
      head.quaternion.copy(headInClip)
      mixer.update(dt)
      headInClip.copy(head.quaternion)
      head.quaternion.premultiply(extraTurn.setFromAxisAngle(UP, turn))
    },
    dispose() {
      mixer.stopAllAction()
      meshes.forEach((mesh) => mesh.skeleton.dispose())
    },
  }
}

export type Npc = NonNullable<Awaited<ReturnType<typeof loadNpc>>>
