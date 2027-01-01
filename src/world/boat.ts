import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { SolidSource } from '../engine/solids'
import { underwater } from '../engine/water'
import { shadowOnly } from './scatter'
import { waveHeight } from './surface'

export const BOAT_POSITION = new THREE.Vector3(-2.3, 0, -1.9)
/** Trong khoảng này thì leo lên thuyền được */
export const BOARD_DISTANCE = 5.8

/** Xa hơn mức này (mét) thì vẽ bản ít tam giác */
const FAR_DISTANCE = 12

/** Thân ghe lúc nằm yên. Sóng chỉ nhấp nhô vài phân nên không cần chạy theo */
function hullOf(group: THREE.Object3D, hull: THREE.Object3D): SolidSource[] {
  group.updateMatrixWorld(true)
  const meshes: SolidSource[] = []
  hull.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.isMesh) meshes.push({ geometry: mesh.geometry, matrices: [mesh.matrixWorld.clone()] })
  })
  return meshes
}

export async function createBoat() {
  const group = new THREE.Group()
  group.position.copy(BOAT_POSITION)
  // mũi quay ra khơi để dây neo không nằm giữa tầm nhìn lúc lặn xuống
  group.rotation.y = 3.6
  const solids: SolidSource[] = []
  let shadow: THREE.InstancedMesh | undefined
  const [gltf, coarse] = await Promise.all([loadOptional('env/ghe-tu.glb'), loadOptional('env/ghe-tu-bong.glb')])
  if (gltf) {
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      underwater(mesh.material as THREE.MeshStandardMaterial)
    })
    const lod = new THREE.LOD()
    ;['boat', 'boat_far'].forEach((name, level) => lod.addLevel(gltf.scene.getObjectByName(name)!, level * FAR_DISTANCE))
    group.add(gltf.scene, lod)
    solids.push(...hullOf(group, lod.levels[1].object))
    // bóng nhòe dưới đáy cách ghe vài mét nên vẽ bằng lưới thô riêng
    const outline = coarse?.scene.getObjectByName('boat_shadow') as THREE.Mesh | undefined
    if (outline) {
      const ladder = gltf.scene.getObjectByName('ladder')
      for (const object of [...lod.levels.map((level) => level.object), ladder]) if (object) object.castShadow = false
      shadow = shadowOnly(new THREE.InstancedMesh(outline.geometry, outline.material, 1))
      shadow.setMatrixAt(0, outline.matrix)
      group.add(shadow)
    }
  }
  return {
    group,
    solids,
    update(time: number) {
      if (shadow) shadow.count = 1
      const { x, z } = BOAT_POSITION
      const y = waveHeight(x, z, time)
      group.position.y = y
      group.rotation.x = (waveHeight(x, z + 1, time) - waveHeight(x, z - 1, time)) * 0.5
      group.rotation.z = (waveHeight(x - 1, z, time) - waveHeight(x + 1, z, time)) * 0.5
    },
  }
}
