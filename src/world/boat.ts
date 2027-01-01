import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { SolidSource } from '../engine/solids'
import { underwater } from '../engine/water'
import { cullTriangles } from './patches'
import { shadowOnly } from './scatter'
import { waveHeight } from './surface'

export const BOAT_POSITION = new THREE.Vector3(-2.3, 0, -1.9)
/** Trong khoảng này thì leo lên thuyền được */
export const BOARD_DISTANCE = 5.8

/** Xa hơn mức này (mét) thì vẽ bản ít tam giác */
const FAR_DISTANCE = 12

/** Ghe dài 13 m, camera thường chỉ thấy một khúc: chia thân làm chừng này khúc, khúc ngoài khung hình thì không vẽ */
const HULL_PARTS = 9
/** Ghe lắc theo sóng và camera xoay sau lúc tính, nên chừa thêm một ít quanh mỗi khúc */
const PART_MARGIN = 0.3

function cullHull(hull: THREE.Mesh) {
  const { index, attributes } = hull.geometry
  const size = new THREE.Box3().setFromBufferAttribute(attributes.position as THREE.BufferAttribute).getSize(new THREE.Vector3())
  const part = Math.max(size.x, size.y, size.z) / HULL_PARTS
  const corner = new THREE.Vector3()
  const partOf = (triangle: number) =>
    corner.fromBufferAttribute(attributes.position, index!.getX(triangle * 3)).divideScalar(part).floor().toArray().join()
  return cullTriangles(hull, partOf, PART_MARGIN)
}

/** Thân ghe hai mức. LOD tự bật tắt cấp của nó, nên thân gần nằm trong một nhóm để còn tắt riêng được */
export function createHull(scene: THREE.Object3D) {
  const lod = new THREE.LOD()
  lod.addLevel(new THREE.Group().add(scene.getObjectByName('boat')!))
  lod.addLevel(scene.getObjectByName('boat_far')!, FAR_DISTANCE)
  return lod
}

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
  let cull: (() => void) | undefined
  const [gltf, coarse] = await Promise.all([loadOptional('env/ghe-tu.glb'), loadOptional('env/ghe-tu-bong.glb')])
  if (gltf) {
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      underwater(mesh.material as THREE.MeshStandardMaterial)
    })
    const hull = gltf.scene.getObjectByName('boat') as THREE.Mesh
    const lod = createHull(gltf.scene)
    cull = cullHull(hull)
    group.add(gltf.scene, lod)
    solids.push(...hullOf(group, lod.levels[1].object))
    // bóng nhòe dưới đáy cách ghe vài mét nên vẽ bằng lưới thô riêng
    const outline = coarse?.scene.getObjectByName('boat_shadow') as THREE.Mesh | undefined
    if (outline) {
      const ladder = gltf.scene.getObjectByName('ladder')
      for (const object of [hull, lod.levels[1].object, ladder]) if (object) object.castShadow = false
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
      cull?.()
    },
  }
}
