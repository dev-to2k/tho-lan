import * as THREE from 'three'
import { loadModel } from '../engine/assets'
import { underwater } from '../engine/water'
import type { Quality } from '../game/types'

export async function createLobster(quality: Quality) {
  const gltf = await loadModel(quality === 'low' ? 'creatures/blue_lobster_lod1.glb' : 'hero/lobster.glb')
  const object = gltf.scene
  object.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    const material = mesh.material as THREE.MeshStandardMaterial
    material.color.setScalar(quality === 'low' ? 1.2 : 1.9)
    underwater(material, { key: 'hero-lobster' })
  })
  const mixer = new THREE.AnimationMixer(object)
  mixer.clipAction(gltf.animations.find(({ name }) => name === 'idle')!).play()
  return { object, update: (dt: number) => mixer.update(dt) }
}
