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
const NEST_RADIUS = 0.25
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

/** Cho ổ ốc dễ thấy. Lưới cát bản nhẹ thưa nên có chỗ nhô cao hơn số đo, vùi mất ổ ốc: đặt lại lên mặt cát vẽ thật. */
export function showNests(nests: Creature[], terrain: THREE.Object3D) {
  const down = new THREE.Vector3(0, -1, 0)
  for (const { prey, object } of nests) {
    object.scale.setScalar(NEST_SCALE)
    object.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (mesh.isMesh) (mesh.material as THREE.MeshStandardMaterial).color.set(NEST_COLOR)
    })
    // đo cả rìa ổ, không thì con nằm phía gò cao bị vùi
    for (const [x, z] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const from = new THREE.Vector3(prey.home.x + x * NEST_RADIUS, 0, prey.home.z + z * NEST_RADIUS)
      const [hit] = new THREE.Raycaster(from, down).intersectObject(terrain, true)
      if (hit) prey.position.y = Math.max(prey.position.y, hit.point.y)
    }
  }
}

/** Ngày tập: mọi ổ nặng như nhau để bán ra vừa đúng tiền kính. */
export function weighNests(nests: Creature[]) {
  const { kgEach } = todayPlan()
  if (kgEach) nests.forEach((nest) => (nest.weightKg = kgEach))
}
