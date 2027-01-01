import * as THREE from 'three'
import { loadOptional } from '../../engine/assets'
import { underwater } from '../../engine/water'
import type { Quality } from '../../game/types'
import { createContactShadow } from '../contactShadow'
import { createPace } from './eye'
import { groundHeight } from './ground'

const SPEED = 0.4 // m/s, đúng với 0,34 m mỗi vòng clip walk dài 0,85 giây
const TURN = 2.5 // rad/s
const FADE = 0.35
const SHY = 0.7 // mét

/** Quanh chỗ phân loại cá và cái cân. look là hướng nhìn lúc ngồi. */
const CAT_SPOTS = [
  { at: [14.3, -1.2], look: [12.6, -3.6] },
  { at: [10.7, -1.1], look: [9.2, -2.6] },
  { at: [6.4, -1.8], look: [9.2, -1] },
]
/** Ngồi một lát, liếm chân, ngồi tiếp rồi mới đi: clip và số giây */
const REST: [string, number][] = [['idle', 12], ['sit_lick', 9], ['idle', 6]]

/** Con mèo bến cá. Thiếu file thì trả về null. */
export async function loadCat(quality: Quality) {
  const gltf = await loadOptional('npc/cat.glb')
  if (!gltf) return null
  const root = gltf.scene
  const skins: THREE.SkinnedMesh[] = []
  root.traverse((node) => {
    if (!(node instanceof THREE.SkinnedMesh)) return
    skins.push(node)
    node.castShadow = quality !== 'low'
    node.receiveShadow = true
    node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.7)
    underwater(node.material as THREE.MeshStandardMaterial)
  })
  // bóng nắng chỉ rõ quanh Bảy, vệt dưới bụng giữ cho con mèo khỏi lơ lửng
  root.add(createContactShadow([0.3, 0.5]))

  const mixer = new THREE.AnimationMixer(root)
  const moves = gltf.animations.map((clip) => ({ name: clip.name, weight: clip.name === 'idle' ? 1 : 0, action: mixer.clipAction(clip).play() }))
  const pace = createPace()
  let spot = 0
  let rest = 0 // đang ở bước nào của REST, hết thì đi
  let waited = 0
  root.position.set(CAT_SPOTS[0].at[0], 0, CAT_SPOTS[0].at[1])

  /** Xoay dần về một điểm, trả về góc còn lệch */
  function turnTo([x, z]: number[], dt: number) {
    const wanted = Math.atan2(x - root.position.x, z - root.position.z) - root.rotation.y
    const turn = Math.atan2(Math.sin(wanted), Math.cos(wanted))
    root.rotation.y += THREE.MathUtils.clamp(turn, -TURN * dt, TURN * dt)
    return Math.abs(turn)
  }

  function sit(dt: number) {
    turnTo(CAT_SPOTS[spot].look, dt)
    waited += dt
    const [clip, seconds] = REST[rest]
    if (waited > seconds) {
      waited = 0
      rest += 1
    }
    return clip
  }

  /** Có Bảy đứng chắn sát bên thì ngồi xuống chờ */
  function stroll(dt: number, visitor: THREE.Vector3) {
    if (Math.hypot(visitor.x - root.position.x, visitor.z - root.position.z) < SHY) return 'idle'
    const next = (spot + 1) % CAT_SPOTS.length
    const [x, z] = CAT_SPOTS[next].at
    const { position } = root
    const left = Math.hypot(x - position.x, z - position.z)
    const isFacing = turnTo([x, z], dt) < 0.5
    const part = isFacing ? Math.min(1, (SPEED * dt) / left) : 0
    position.x += (x - position.x) * part
    position.z += (z - position.z) * part
    if (part === 1) {
      spot = next
      rest = 0
    }
    return 'walk'
  }

  return {
    root,
    update(dt: number, visitor: THREE.Vector3) {
      const clip = rest < REST.length ? sit(dt) : stroll(dt, visitor)
      root.position.y = groundHeight(root.position.x, root.position.z)
      const beat = pace.next(root.position, dt)
      root.visible = pace.isSeen
      if (!beat) return
      for (const move of moves) {
        const step = beat.dt / FADE
        move.weight = THREE.MathUtils.clamp(move.weight + (move.name === clip ? step : -step), 0, 1)
      }
      const total = moves.reduce((sum, { weight }) => sum + weight, 0)
      for (const { weight, action } of moves) action.setEffectiveWeight(weight / total)
      mixer.update(beat.dt)
    },
    dispose() {
      mixer.stopAllAction()
      skins.forEach(({ skeleton }) => skeleton.dispose())
    },
  }
}
