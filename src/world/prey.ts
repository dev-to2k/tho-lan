// Luật hành vi con mồi (thiết kế 01 mục 6). Không import three.js để dùng lại được với engine khác.

export type PreyState = 'idle' | 'lured' | 'retreat' | 'flee' | 'hidden' | 'grabbed' | 'caught'

export interface PreyParams {
  /** pickup, lure hoặc back_grab */
  catchType: string
  holdTime: number
  senseRadius?: number
  alertRate?: number
  alertDecay?: number
  facingMultFront?: number
  facingMultBack?: number
  lurePokes?: number
  luredOutSec?: number
  luredCrawlM?: number
  luredCrawlSec?: number
  lureRangeM?: number
  lureAngleDeg?: number
  grabMinHeightM?: number
  fleeSpeed?: number
  fleeDurationSec?: number
  hideTimeSec?: number
  backAngleDeg?: number
}

export interface Point {
  x: number
  y: number
  z: number
}

export interface Prey {
  state: PreyState
  timer: number
  alert: number
  pokes: number
  home: Point
  yaw: number
  position: Point
  params: PreyParams
}

/** Người chơi nhìn từ phía con mồi */
export interface Hunter {
  position: Point
  speed: number
  lampOnPrey: boolean
}

export type GrabResult = 'ok' | 'damaged' | 'too_low' | 'pinched' | 'unavailable'

export function createPrey(params: PreyParams, home: Point, yaw: number): Prey {
  return { state: 'idle', timer: 0, alert: 0, pokes: 0, home, yaw, position: { ...home }, params }
}

export function distanceTo(prey: Prey, point: Point) {
  return Math.hypot(point.x - prey.position.x, point.y - prey.position.y, point.z - prey.position.z)
}

/** Góc (độ) giữa hướng mặt con vật và người chơi */
export function angleFromFace(prey: Prey, point: Point) {
  const dx = point.x - prey.position.x
  const dz = point.z - prey.position.z
  const length = Math.hypot(dx, dz) || 1
  const dot = (dx * Math.sin(prey.yaw) + dz * Math.cos(prey.yaw)) / length
  return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI
}

function enter(prey: Prey, state: PreyState) {
  prey.state = state
  prey.timer = 0
}

/** Dời con vật theo hướng mặt một đoạn tính từ hang */
function placeAhead(prey: Prey, distance: number) {
  prey.position.x = prey.home.x + Math.sin(prey.yaw) * distance
  prey.position.z = prey.home.z + Math.cos(prey.yaw) * distance
}

function updateAlert(prey: Prey, hunter: Hunter, dt: number) {
  const { senseRadius = 0, alertRate = 0, alertDecay = 0.2, facingMultFront = 1.5, facingMultBack = 1.1 } = prey.params
  if (senseRadius === 0) return
  const near = distanceTo(prey, hunter.position) < senseRadius
  const isInFront = angleFromFace(prey, hunter.position) <= 90
  // đèn chỉ làm nó chói khi rọi vào mặt, rình từ sau lưng thì không sao
  if (near && hunter.lampOnPrey && isInFront) prey.alert += 0.05 * dt
  if (near && hunter.speed >= 0.15) {
    const facing = isInFront ? facingMultFront : facingMultBack
    prey.alert += alertRate * (hunter.speed / 2) ** 2 * facing * dt
  } else {
    prey.alert -= alertDecay * dt
  }
  prey.alert = Math.min(1, Math.max(0, prey.alert))
}

/** Trả về true đúng lúc con vật bỏ chạy */
export function updatePrey(prey: Prey, hunter: Hunter, dt: number): boolean {
  const { params } = prey
  prey.timer += dt
  switch (prey.state) {
    case 'idle':
      updateAlert(prey, hunter, dt)
      if (prey.alert >= 1) {
        enter(prey, 'flee')
        return true
      }
      return false
    case 'lured': {
      const crawlSec = params.luredCrawlSec ?? 1
      placeAhead(prey, Math.min(prey.timer / crawlSec, 1) * (params.luredCrawlM ?? 0.8))
      if (prey.timer > crawlSec + (params.luredOutSec ?? 4)) enter(prey, 'retreat')
      return false
    }
    case 'retreat':
      placeAhead(prey, Math.max(0, 1 - prey.timer) * (params.luredCrawlM ?? 0.8))
      if (prey.timer > 1) {
        prey.pokes = 0
        enter(prey, 'idle')
      }
      return false
    case 'flee':
      if (prey.timer > (params.fleeDurationSec ?? 1)) enter(prey, 'hidden')
      return false
    case 'hidden':
      if (prey.timer > (params.hideTimeSec ?? 12)) {
        Object.assign(prey.position, prey.home)
        prey.alert = 0
        prey.pokes = 0
        enter(prey, 'idle')
      }
      return false
    default:
      return false
  }
}

export function pokePrey(prey: Prey) {
  if (prey.state !== 'idle' || prey.params.catchType !== 'lure') return
  prey.pokes += 1
  if (prey.pokes >= (prey.params.lurePokes ?? 2)) enter(prey, 'lured')
}

export function scare(prey: Prey) {
  enter(prey, 'flee')
}

export function grabPrey(prey: Prey, hunter: Point): GrabResult {
  const { params } = prey
  if (prey.state !== 'idle' && prey.state !== 'lured') return 'unavailable'
  if (params.catchType === 'back_grab' && angleFromFace(prey, hunter) < (params.backAngleDeg ?? 110)) return 'pinched'
  if (prey.state === 'lured' && hunter.y - prey.position.y < (params.grabMinHeightM ?? 0)) return 'too_low'
  return params.catchType === 'lure' && prey.state === 'idle' ? 'damaged' : 'ok'
}

/** Bốn luật gom một chỗ để bản Rust thay được cả bộ */
export const preyRules = { update: updatePrey, poke: pokePrey, scare, grab: grabPrey }
export type PreyRules = typeof preyRules
