import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { loadOptional } from '../engine/assets'
import { underwater } from '../engine/water'
import type { Quality } from '../game/types'

/** File có tới ba lưới cùng xương, kỹ tới thô; mỗi lưới hiện từ ngần này lần thân */
const LEVEL_FROM_LENGTHS = [0, 3, 6.5]
/** Vây, tay quạt rộng hơn lúc đứng yên nên khối bao phải nới ra */
const BOUNDS_MARGIN = 1.6

const isSkinned = (root: THREE.Object3D) => root.getObjectsByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh[]
const detailOf = (mesh: THREE.Mesh) => mesh.geometry.index?.count ?? 0

/** Một con vật có xương: chỉ hiện lưới hợp với khoảng cách */
export class Skinned {
  object: THREE.Object3D
  mixer: THREE.AnimationMixer
  clips: THREE.AnimationClip[]
  private levels: THREE.SkinnedMesh[]
  private length: number

  constructor(object: THREE.Object3D, clips: THREE.AnimationClip[], length: number) {
    this.object = object
    this.clips = clips
    this.length = length
    this.mixer = new THREE.AnimationMixer(object)
    this.levels = isSkinned(object).sort((a, b) => detailOf(b) - detailOf(a))
  }

  show(distance: number, hasShadow: boolean) {
    const from = this.levels.map((_, i) => LEVEL_FROM_LENGTHS[i] * this.length)
    const shown = from.findLastIndex((start) => distance >= start)
    this.levels.forEach((mesh, i) => {
      mesh.visible = i === shown
      mesh.castShadow = hasShadow
    })
  }
}

/** count con dùng chung hình; thiếu file thì trả về mảng rỗng */
export async function loadSkinned(file: string, count: number, length: number, quality: Quality) {
  const gltf = await loadOptional(`creatures/${file}${quality === 'high' ? '' : '_lod1'}.glb`)
  if (!gltf) return []
  isSkinned(gltf.scene).forEach((mesh) => {
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius *= BOUNDS_MARGIN
    underwater(mesh.material as THREE.MeshStandardMaterial)
  })
  return Array.from({ length: count }, () => {
    const object = cloneSkinned(gltf.scene)
    const copies = isSkinned(object)
    isSkinned(gltf.scene).forEach((mesh, i) => (copies[i].boundingSphere = mesh.boundingSphere!.clone()))
    return new Skinned(object, gltf.animations, length)
  })
}
