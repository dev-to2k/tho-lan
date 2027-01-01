import * as THREE from 'three'
import dayData from '../game/data/day.json'
import { getDay, todayPlan } from '../game/day'
import { getState } from '../game/store'
import type { Creature, Placement } from '../world/creatures'

/** Chỗ xuống nước khi lội từ bãi, đầu vừa chìm. Cũng là chỗ lên bờ. */
export const WADE_ENTRY = new THREE.Vector3(0.8, -0.9, 2.2)
/** Cúi sẵn xuống để ổ ốc đầu tiên nằm giữa màn hình */
export const WADE_PITCH = -0.72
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

/** Ngày tập: mọi ổ nặng như nhau để bán ra vừa đúng tiền kính. */
export function weighNests(nests: Creature[]) {
  const { kgEach } = todayPlan()
  if (kgEach) nests.forEach((nest) => (nest.weightKg = kgEach))
}
