import * as THREE from 'three'
import { loadModel, loadOptional } from '../engine/assets'
import type { SolidSource } from '../engine/solids'
import { underwater } from '../engine/water'
import { hasFatherBoat } from '../game/day'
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

/** Dây neo cột ở mũi ghe ông Tư, mũi thuyền của cha thấp và ngắn hơn */
const OWN_ANCHOR = new THREE.Vector3(-0.09, -0.4, -0.75)
const OWN_LADDER = new THREE.Vector3(0.93, 0.5, 0.2)

/** onLaunch nhận vỏ thuyền của cha khi nó thay chỗ ghe ông Tư */
export async function createBoat(onLaunch: (hull: SolidSource[]) => void) {
  const group = new THREE.Group()
  group.position.copy(BOAT_POSITION)
  // mũi quay ra khơi để dây neo không nằm giữa tầm nhìn lúc lặn xuống
  group.rotation.y = 3.6
  const solids: SolidSource[] = []
  let shadow: THREE.InstancedMesh | undefined
  let isOwn = false
  const tuBoat = new THREE.Group()
  group.add(tuBoat)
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
    group.add(gltf.scene)
    tuBoat.add(lod)
    solids.push(...hullOf(group, lod.levels[1].object))
    // bóng nhòe dưới đáy cách ghe vài mét nên vẽ bằng lưới thô riêng
    const outline = coarse?.scene.getObjectByName('boat_shadow') as THREE.Mesh | undefined
    if (outline) {
      const ladder = gltf.scene.getObjectByName('ladder')
      for (const object of [...lod.levels.map((level) => level.object), ladder]) if (object) object.castShadow = false
      shadow = shadowOnly(new THREE.InstancedMesh(outline.geometry, outline.material, 1))
      shadow.setMatrixAt(0, outline.matrix)
      tuBoat.add(shadow)
    }
  }

  async function launch() {
    tuBoat.visible = false
    const { scene } = await loadModel('shore/thuyen_cha_3.glb')
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.castShadow = true
      node.receiveShadow = true
      underwater(node.material)
    })
    group.add(scene)
    group.getObjectByName('anchor_line')?.position.add(OWN_ANCHOR)
    group.getObjectByName('ladder')?.position.copy(OWN_LADDER)
    onLaunch(hullOf(group, scene))
  }

  /** Góp đủ ba lần thì từ đó ra khơi bằng thuyền của cha */
  function changeBoat() {
    if (isOwn || !hasFatherBoat()) return
    isOwn = true
    launch().catch(() => {
      console.warn('Chưa tải được thuyền của cha, đi tạm ghe ông Tư')
      tuBoat.visible = true
    })
  }

  return {
    group,
    solids,
    changeBoat,
    get isTu() {
      return tuBoat.visible
    },
    update(time: number) {
      changeBoat()
      if (shadow) shadow.count = 1
      const { x, z } = BOAT_POSITION
      const y = waveHeight(x, z, time)
      group.position.y = y
      group.rotation.x = (waveHeight(x, z + 1, time) - waveHeight(x, z - 1, time)) * 0.5
      group.rotation.z = (waveHeight(x - 1, z, time) - waveHeight(x + 1, z, time)) * 0.5
    },
  }
}
