import * as THREE from 'three'
import { loadModel } from '../../engine/assets'
import { underwater } from '../../engine/water'
import { createBackdrop, createSurface, waveHeight } from '../surface'
import layout from './layout.json'

const SHIRTS: Record<string, string> = { npc_ngan: '#8f3f4a', npc_tu: '#5d6b58', npc_may: '#c98a3c', npc_hai: '#3d566e' }

const paint = (color: string) => underwater(new THREE.MeshStandardMaterial({ color, roughness: 0.9 }))

/** Góc quay để đứng ở at mà nhìn về look, mặt trước là +Z. */
export const facing = (at: number[], look: number[]) => Math.atan2(look[0] - at[0], look[1] - at[at.length - 1])

/** Người tạm: thân, đầu, nón lá. */
function createPerson({ id, at, look }: (typeof layout.people)[number]) {
  const group = new THREE.Group()
  group.name = id
  group.position.set(at[0], at[1], at[2])
  group.rotation.y = facing(at, look)
  const part = (geometry: THREE.BufferGeometry, color: string, y: number) => {
    const mesh = new THREE.Mesh(geometry, paint(color))
    mesh.position.y = y
    mesh.castShadow = true
    group.add(mesh)
  }
  part(new THREE.CapsuleGeometry(0.14, 0.62, 4, 10), '#2e3138', 0.45)
  part(new THREE.CapsuleGeometry(0.2, 0.42, 4, 12), SHIRTS[id], 1.1)
  part(new THREE.SphereGeometry(0.125, 16, 12), '#b07a55', 1.56)
  part(new THREE.ConeGeometry(0.27, 0.17, 20), '#d8c58f', 1.7)
  return group
}

/** Bến dựng bằng Blender, kèm trời, mặt nước và người đứng bến. */
export async function createHarbour() {
  const { scene } = await loadModel('shore/ben.glb')
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    underwater(mesh.material as THREE.MeshStandardMaterial)
  })
  const group = new THREE.Group()
  const surface = createSurface()
  const boat = scene.getObjectByName('thuyen_tu')
  group.add(createBackdrop(), scene, surface, ...layout.people.map(createPerson))
  return {
    group,
    update(time: number, camera: THREE.Vector3) {
      surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
      if (!boat) return
      const { x, z } = boat.position
      boat.position.y = waveHeight(x, z, time)
      boat.rotation.z = (waveHeight(x - 1, z, time) - waveHeight(x + 1, z, time)) * 0.5
    },
  }
}

