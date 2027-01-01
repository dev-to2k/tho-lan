import * as THREE from 'three'

export interface Ball {
  center: THREE.Vector3
  radius: number
}

export interface Surroundings {
  obstacles: Ball[]
  /** đá và san hô theo đúng hình đang thấy */
  isTouching?: (point: THREE.Vector3, radius: number) => boolean
  ground: (x: number, z: number) => number
  /** độ cao mặt nước ngay chỗ người chơi */
  waterTop: number
}

/** Chỗ đứng của camera so với mắt thợ lặn: lệch vai phải, cao hơn, phía sau (trục của camera) */
export const SHOULDER = new THREE.Vector3(0.45, 0.8, 3.5)
const BALL_MARGIN = 0.5
/** điểm đặt camera cách đáy chừng này, dọc đường lùi thì chỉ cần không chạm */
const GROUND_MARGIN = 0.4
const GROUND_TOUCH = 0.15
const WATER_MARGIN = 0.3
const STEPS = 14
/** Lề giữa camera và mặt đá: mỏng ở sát lưng thợ lặn, dày dần khi lùi xa, mét */
const ROCK_MARGIN = { near: 0.12, far: 0.35, growth: 0.15 }

const toCenter = new THREE.Vector3()
const probe = new THREE.Vector3()
const raised = new THREE.Vector3()

/** Phần đường đi (0..1) từ eye theo offset trước khi chạm quả cầu */
function reachToBall(eye: THREE.Vector3, offset: THREE.Vector3, { center, radius }: Ball) {
  toCenter.subVectors(center, eye)
  const a = offset.lengthSq()
  const b = toCenter.dot(offset)
  // đang ép sát đá thì lề mỏng, dày dần về phía camera: lùi dọc theo mặt đá không bị coi là hết chỗ
  const gap = Math.max(0, toCenter.length() - radius)
  const passingAt = Math.max(0, b) / Math.sqrt(a)
  const thin = gap * 0.4
  const wide = Math.min(BALL_MARGIN, thin + passingAt * 0.15)
  // mắt đã nằm trong lề dày của tảng đá lớn thì chỉ còn xét lề mỏng
  const r = radius + (wide < gap ? wide : thin)
  const c = toCenter.lengthSq() - r * r
  // tâm ở phía ngược lại thì lùi ra chỉ càng xa
  if (b <= 0) return 1
  if (c <= 0) return 0
  const discriminant = b * b - a * c
  if (discriminant < 0) return 1
  return Math.min(1, (b - Math.sqrt(discriminant)) / a)
}

/** Cần nâng (dương) hay hạ camera bao nhiêu để nó cùng phía mặt nước với thợ lặn và không nằm dưới đáy */
export function verticalShift(eye: THREE.Vector3, offset: THREE.Vector3, { ground, waterTop }: Surroundings) {
  const y = eye.y + offset.y
  const underwater = eye.y < waterTop - WATER_MARGIN
  const lowest = ground(eye.x + offset.x, eye.z + offset.z) + GROUND_MARGIN
  const wanted = underwater ? Math.min(y, waterTop - WATER_MARGIN) : Math.max(y, waterTop + WATER_MARGIN)
  return Math.max(wanted, lowest) - y
}

/** Camera lùi được bao xa (0..1 của offset) trước khi vướng đá hay gò cát */
export function cameraReach(eye: THREE.Vector3, offset: THREE.Vector3, around: Surroundings) {
  let reach = 1
  for (const ball of around.obstacles) reach = Math.min(reach, reachToBall(eye, offset, ball))
  const length = offset.length()
  for (let i = 1; i <= STEPS; i++) {
    const t = (reach * i) / STEPS
    probe.copy(eye).addScaledVector(offset, t)
    const margin = Math.min(ROCK_MARGIN.far, ROCK_MARGIN.near + length * t * ROCK_MARGIN.growth)
    if (probe.y < around.ground(probe.x, probe.z) + GROUND_TOUCH || around.isTouching?.(probe, margin)) return (reach * (i - 1)) / STEPS
  }
  return reach
}

/** Vướng phía sau thì nhấc camera lên cao dần, rồi mới lách sang hai bên (radian, thợ lặn vẫn trong khung hình) */
const LIFTS = [0, 0.8, 1.6, 2.4]
const SWINGS = [0, -0.5, 0.35]
const ROOMY = 0.75
const UP = new THREE.Vector3(0, 1, 0)

/** Độ nâng và góc lách thoáng nhất */
export function findRoom(eye: THREE.Vector3, offset: THREE.Vector3, around: Surroundings) {
  let best = { shift: 0, swing: 0, reach: -1 }
  for (const swing of SWINGS) {
    for (const lift of LIFTS) {
      raised.copy(offset).applyAxisAngle(UP, swing)
      raised.y += lift
      const shift = lift + verticalShift(eye, raised, around)
      raised.y = offset.y + shift
      const reach = cameraReach(eye, raised, around)
      if (reach >= ROOMY) return { shift, swing, reach }
      if (reach > best.reach) best = { shift, swing, reach }
    }
  }
  return best
}

/** Góc ngả tối thiểu (radian) để chân không cắm xuống đáy; 0 là đứng thẳng */
export function leanAboveGround(clearance: number, legLength: number) {
  return Math.acos(THREE.MathUtils.clamp((clearance - 0.15) / legLength, -0.1, 1))
}
