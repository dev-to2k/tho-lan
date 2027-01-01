import * as THREE from 'three'
import dayData from '../game/data/day.json'
import { getDay, todayPlan } from '../game/day'
import { getState } from '../game/store'
import type { Creature, Placement } from '../world/creatures'

/** Chỗ xuống nước khi lội từ bãi, đầu vừa chìm. Cũng là chỗ lên bờ. */
export const WADE_ENTRY = new THREE.Vector3(0.8, -1.5, 2.2)
/** Ổ ốc hai lượt tập to hơn một chút để mắt chưa quen vẫn thấy trên nền cát */
const NEST_SCALE = 1.7
/** Vỏ trắng chìm hẳn vào cát trắng nên hai lượt này nhuộm nâu thêm */
const NEST_COLOR = '#b5602c'
/** Cúi sẵn xuống để ổ ốc đầu tiên nằm giữa màn hình */
export const WADE_PITCH = -0.8
/** Nổi lên trong khoảng này quanh chỗ xuống nước thì lội vô bờ được */
export const WADE_DISTANCE = 4.5

/** Đang lội bãi cạn: không có thuyền, lên xuống ngay ở bãi. Demo và lặn từ thuyền thì không. */
export function isWading() {
  const { phase, zone } = getState()
  const isMenu = phase === 'title' || phase === 'loading'
  return getDay().active && !isMenu && zone === 'zone_reef' && todayPlan().go === 'wade'
}

/** Ổ đầu nằm thẳng trước mặt. Bỏ ổ thứ ba để ổ kế tiếp dẫn về phía khe đá có tôm. */
export function wadeNests(spots: Placement[]): Placement[] {
  const plan = dayData.fixedDays.find(({ id }) => id === todayPlan().id)
  const first = { x: WADE_ENTRY.x, z: WADE_ENTRY.z + (plan?.firstNestM ?? 2), yaw: 0 }
  return [first, ...spots.filter((_, i) => i !== 0 && i !== 2)]
}

/** Cho ổ ốc dễ thấy. Phóng phần bên trong, vì cỡ của chính con vật do Creature đặt lại mỗi khung hình. */
export function showNests(nests: Creature[]) {
  for (const { object } of nests) {
    object.children[0].scale.setScalar(NEST_SCALE / object.scale.x)
    object.traverse((node) => {
      const mesh = node as THREE.Mesh
      // viền sáng quanh vỏ dùng vật liệu riêng, không có màu để nhuộm
      if (mesh.isMesh && 'color' in mesh.material) (mesh.material as THREE.MeshStandardMaterial).color.set(NEST_COLOR)
    })
  }
}

/** Ngày tập: mọi ổ nặng như nhau để bán ra vừa đúng tiền kính. */
export function weighNests(nests: Creature[]) {
  const { kgEach } = todayPlan()
  if (kgEach) nests.forEach((nest) => (nest.weightKg = kgEach))
}
