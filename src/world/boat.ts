import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import { underwater } from '../engine/water'
import { waveHeight } from './surface'

export const BOAT_POSITION = new THREE.Vector3(-1.6, 0, -1.2)
/** Trong khoảng này thì leo lên thuyền được */
export const BOARD_DISTANCE = 4.6

export async function createBoat() {
  const group = new THREE.Group()
  group.position.copy(BOAT_POSITION)
  group.rotation.y = 0.5
  const gltf = await loadOptional('env/boat.glb')
  if (gltf) {
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      underwater(mesh.material as THREE.MeshStandardMaterial)
    })
    group.add(gltf.scene)
  }
  return {
    group,
    update(time: number) {
      const { x, z } = BOAT_POSITION
      const y = waveHeight(x, z, time)
      group.position.y = y
      group.rotation.x = (waveHeight(x, z + 1, time) - waveHeight(x, z - 1, time)) * 0.5
      group.rotation.z = (waveHeight(x - 1, z, time) - waveHeight(x + 1, z, time)) * 0.5
    },
  }
}
