import * as THREE from 'three'
import { loadModel } from '../../engine/assets'
import { underwater } from '../../engine/water'
import { boatStage } from '../../game/day'
import { waveHeight } from '../surface'
import { openGround } from './ground'
import layout from './layout.json'

const { at: BEACH, yaw } = layout.items.find(({ id }) => id === 'thuyen_cha')!
/** Hạ thủy rồi thì neo bên trái cầu, mũi quay vào bờ */
const AFLOAT = new THREE.Vector3(0.15, 0, 7.8)
const LAST_STAGE = 3

/** Thuyền của cha đổi hình theo số lần đã góp. Chưa góp thì là chiếc úp trên cát có sẵn trong bến. */
export function createFatherBoat(wreck: THREE.Object3D | undefined) {
  const group = new THREE.Group()
  let stage = 0
  let isGone = false

  async function show(next: number) {
    const { scene } = await loadModel(`shore/thuyen_cha_${next}.glb`)
    if (isGone || stage !== next) return
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.castShadow = true
      node.receiveShadow = true
      underwater(node.material)
    })
    if (wreck) wreck.visible = false
    group.clear()
    group.add(scene)
    group.position.fromArray(BEACH)
    group.rotation.y = yaw
    if (next < LAST_STAGE) return
    openGround('thuyen_cha')
    group.position.copy(AFLOAT)
    group.rotation.y = Math.PI
  }

  return {
    group,
    update(time: number) {
      const now = boatStage()
      if (now !== stage) {
        stage = now
        show(now).catch(() => console.warn(`Chưa tải được thuyền của cha, bậc ${now}`))
      }
      if (group.position.z !== AFLOAT.z) return
      const { x, z } = AFLOAT
      group.position.y = waveHeight(x, z, time) * 0.6
      group.rotation.z = (waveHeight(x + 1, z, time) - waveHeight(x - 1, z, time)) * 0.4
    },
    dispose() {
      isGone = true
    },
  }
}
