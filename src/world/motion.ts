// Cử động từng loài: từ trạng thái trong prey.ts suy ra clip, chỗ đứng và góc xoay. Không import three.js.
import type { Point, Prey } from './prey.ts'

export interface Pose {
  clip: string
  timeScale: number
  position: Point
  yaw: number
  /** Lật trái phải: ghẹ chỉ có clip lướt sang một bên */
  mirror: boolean
  /** Đang hất cát, để lớp vẽ thả bụi */
  kicksSand: boolean
}

export interface MotionWorld {
  hunter: Point
  /** Chỗ này bơi qua và vùi xuống được không */
  isSand(x: number, z: number): boolean
}

export interface Motion {
  /** Còn vẽ con vật khi luật chơi coi như nó đã trốn */
  drawWhenHidden: boolean
  update(prey: Prey, world: MotionWorld, dt: number): Pose
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
/** Góc về khoảng -PI..PI */
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

function restPose(prey: Prey, clip: string, timeScale = 1): Pose {
  return { clip, timeScale, position: prey.position, yaw: prey.yaw, mirror: false, kicksSand: false }
}

// ---------- Ghẹ xanh ----------
const CRAB = {
  /** Xoay tối đa khi vọt đi, để hông hướng ra xa người chơi */
  maxTurn: 1.1,
  turnSec: 0.25,
  /** Ngóc khỏi cát khi bị chú ý, chui lại khi yên đủ lâu */
  riseAlert: 0.2,
  calmSec: 6,
  digSec: 0.9,
  /** Lệch hướng chạy thử lần lượt khi bị đá chặn */
  detours: [0, 0.5, -0.5, 1, -1, 1.5, -1.5],
}

interface Dash {
  from: Point
  angle: number
  length: number
  yawFrom: number
  yawTurn: number
  mirror: boolean
}

/** Hướng chạy là góc atan2(dx, dz). Chọn hướng xa người chơi nhất mà không đâm vào đá. */
export function planDash(prey: Prey, world: MotionWorld): Dash {
  const { position, params } = prey
  const full = (params.fleeSpeed ?? 1) * (params.fleeDurationSec ?? 1)
  const away = Math.atan2(position.x - world.hunter.x, position.z - world.hunter.z)
  const clearLength = (angle: number) => {
    let length = 0
    while (length < full && world.isSand(position.x + Math.sin(angle) * (length + 0.25), position.z + Math.cos(angle) * (length + 0.25))) length += 0.25
    return Math.min(length, full)
  }
  const options = CRAB.detours.map((detour) => ({ angle: away + detour, length: clearLength(away + detour) }))
  const best = options.reduce((a, b) => (b.length > a.length + 0.5 ? b : a))
  // +X cục bộ của con vật chỉ về góc yaw + 90 độ
  const rightTurn = wrap(best.angle - Math.PI / 2 - prey.yaw)
  const leftTurn = wrap(best.angle + Math.PI / 2 - prey.yaw)
  const mirror = Math.abs(leftTurn) < Math.abs(rightTurn)
  const turn = mirror ? leftTurn : rightTurn
  return {
    from: { ...position },
    angle: best.angle,
    length: best.length,
    yawFrom: prey.yaw,
    yawTurn: Math.min(CRAB.maxTurn, Math.max(-CRAB.maxTurn, turn)),
    mirror,
  }
}

/** Ghẹ xanh: vùi cát, giơ càng, lướt ngang rồi vùi lại ở chỗ mới */
export class CrabMotion implements Motion {
  drawWhenHidden = true
  private buried: boolean
  private calm = 0
  private digging = 0
  private dash: Dash | null = null

  constructor(startsBuried: boolean) {
    this.buried = startsBuried
  }

  update(prey: Prey, world: MotionWorld, dt: number): Pose {
    this.digging = Math.max(0, this.digging - dt)
    switch (prey.state) {
      case 'flee':
        return this.flee(prey, world)
      case 'hidden':
        return this.settle(prey)
      case 'grabbed':
      case 'caught':
        return restPose(prey, 'grabbed')
      default:
        return this.rest(prey, dt)
    }
  }

  private flee(prey: Prey, world: MotionWorld): Pose {
    this.dash ??= planDash(prey, world)
    const { from, angle, length, yawFrom, yawTurn, mirror } = this.dash
    const t = clamp01(prey.timer / (prey.params.fleeDurationSec ?? 1))
    // vọt mạnh lúc đầu rồi nước hãm lại
    const along = length * (1 - (1 - t) ** 2.2)
    prey.position.x = from.x + Math.sin(angle) * along
    prey.position.z = from.z + Math.cos(angle) * along
    prey.yaw = yawFrom + yawTurn * smooth(clamp01(prey.timer / CRAB.turnSec))
    return { ...restPose(prey, 'flee', 1.25 - 0.5 * t), mirror, kicksSand: prey.timer < 0.2 }
  }

  /** Dừng đâu thì vùi ở đó, và từ nay coi chỗ đó là nhà */
  private settle(prey: Prey): Pose {
    if (this.dash) {
      prey.home = { ...prey.position }
      this.dash = null
      this.dig()
    }
    return { ...restPose(prey, 'buried'), kicksSand: this.digging > 0 }
  }

  private dig() {
    this.buried = true
    this.digging = CRAB.digSec
  }

  private rest(prey: Prey, dt: number): Pose {
    this.calm = prey.alert > 0 ? 0 : this.calm + dt
    if (this.buried && prey.alert > CRAB.riseAlert) this.buried = false
    else if (!this.buried && this.calm > CRAB.calmSec) this.dig()
    if (this.buried) return { ...restPose(prey, 'buried'), kicksSand: this.digging > 0 }
    if (prey.alert >= 0.5) return restPose(prey, 'threat', 0.8 + prey.alert)
    return restPose(prey, 'idle', 1 + prey.alert)
  }
}

// ---------- Tôm hùm ----------
const LOBSTER = {
  /** Một cú búng đuôi, khớp độ dài clip flee */
  flipSec: 0.45,
  /** Phần quãng đường đi được trong nhát gập đuôi, còn lại là trôi */
  powerShare: 0.62,
  powerTime: 0.3,
  /** Lùi trong hang, không dài bằng lúc bơi ngoài */
  fleeScale: 0.45,
  /** Chân quạt nhanh hơn mức này thì nhìn như tua phim */
  maxStride: 4,
  /** Con ở ngoài hang: búng lùi ngắn hơn khoảng trống sau lưng ngần này, hết sợ thì bò về */
  spareM: 0.25,
  returnSec: 4,
}

/** Quãng đường (0..1) sau t giây: mỗi cú búng vọt nhanh rồi trôi chậm */
export function flipProgress(seconds: number, duration: number, flipSec = LOBSTER.flipSec) {
  const flips = Math.max(1, Math.round(duration / flipSec))
  const at = clamp01(seconds / duration) * flips
  const done = Math.min(flips - 1, Math.floor(at))
  const phase = at - done
  const { powerShare, powerTime } = LOBSTER
  const within = phase < powerTime
    ? powerShare * smooth(phase / powerTime)
    : powerShare + (1 - powerShare) * (1 - (1 - (phase - powerTime) / (1 - powerTime)) ** 2)
  return (done + within) / flips
}

/** Tôm hùm: râu dựng khi nghi, bò ra, búng đuôi lùi về hang */
export class LobsterMotion implements Motion {
  drawWhenHidden: boolean
  readonly walkSpeed: number
  readonly fleeM: number

  /**
   * walkSpeed: mét mỗi giây mà clip walk bước khi timeScale = 1.
   * roomM: khoảng trống quanh con ở ngoài hang. Không có là ở trong hang, lùi vào thì khuất.
   */
  constructor(walkSpeed: number, roomM?: number) {
    this.walkSpeed = walkSpeed
    this.drawWhenHidden = roomM !== undefined
    this.fleeM = roomM === undefined ? Infinity : Math.max(0, roomM - LOBSTER.spareM)
  }

  update(prey: Prey, _world: MotionWorld, _dt: number): Pose {
    const { params } = prey
    const crawlM = params.luredCrawlM ?? 0.8
    const crawlSec = params.luredCrawlSec ?? 1
    switch (prey.state) {
      case 'lured':
        return prey.timer < crawlSec ? restPose(prey, 'walk', Math.min(LOBSTER.maxStride, crawlM / crawlSec / this.walkSpeed)) : restPose(prey, 'idle', 1.4)
      case 'retreat':
        return restPose(prey, 'walk', -Math.min(LOBSTER.maxStride, crawlM / this.walkSpeed))
      case 'flee':
        return this.flee(prey)
      case 'hidden':
        return this.comeBack(prey)
      case 'grabbed':
      case 'caught':
        return restPose(prey, 'grabbed')
      default:
        return prey.alert >= 0.5 ? restPose(prey, 'alert', 0.6 + prey.alert) : restPose(prey, 'idle', 1 + prey.alert)
    }
  }

  private flee(prey: Prey): Pose {
    const duration = prey.params.fleeDurationSec ?? 1
    this.placeBehind(prey, flipProgress(prey.timer, duration))
    const flips = Math.max(1, Math.round(duration / LOBSTER.flipSec))
    return { ...restPose(prey, 'flee', (flips * LOBSTER.flipSec) / duration), kicksSand: prey.timer < 0.15 }
  }

  /** Quãng búng lùi khi bỏ chạy, mét */
  private fleeLength({ params }: Prey) {
    return Math.min(this.fleeM, (params.fleeSpeed ?? 1) * (params.fleeDurationSec ?? 1) * LOBSTER.fleeScale)
  }

  /** share: phần quãng đường bỏ chạy, 0 là đang ở nhà */
  private placeBehind(prey: Prey, share: number) {
    const back = this.fleeLength(prey) * share
    prey.position.x = prey.home.x - Math.sin(prey.yaw) * back
    prey.position.z = prey.home.z - Math.cos(prey.yaw) * back
  }

  /** Con ở ngoài hang không biến mất: dựng râu canh chừng rồi bò về chỗ cũ, tới nơi thì luật coi là hết trốn */
  private comeBack(prey: Prey): Pose {
    const left = (prey.params.hideTimeSec ?? 12) - prey.timer
    this.placeBehind(prey, clamp01(left / LOBSTER.returnSec))
    if (left > LOBSTER.returnSec) return restPose(prey, 'alert', 1.2)
    return restPose(prey, 'walk', Math.min(LOBSTER.maxStride, this.fleeLength(prey) / LOBSTER.returnSec / this.walkSpeed))
  }
}

// ---------- Cua hoàng đế ----------
/** Mét mỗi giây mà clip flee bước khi timeScale = 1 */
const CLIP_FLEE_SPEED = 0.5

/** Cua hoàng đế: nặng, chỉ bước ngang chậm */
export class KingCrabMotion implements Motion {
  drawWhenHidden = false

  update(prey: Prey, _world: MotionWorld, _dt: number): Pose {
    if (prey.state === 'grabbed' || prey.state === 'caught') return restPose(prey, 'grabbed')
    if (prey.state !== 'flee') return restPose(prey, 'idle', 1 + prey.alert * 2.5)
    const duration = prey.params.fleeDurationSec ?? 1
    const along = (prey.params.fleeSpeed ?? 1) * duration * clamp01(prey.timer / duration)
    prey.position.x = prey.home.x + Math.sin(prey.yaw + Math.PI / 2) * along
    prey.position.z = prey.home.z + Math.cos(prey.yaw + Math.PI / 2) * along
    return restPose(prey, 'flee', (prey.params.fleeSpeed ?? 1) / CLIP_FLEE_SPEED)
  }
}

/** Ốc nằm yên */
export class StillMotion implements Motion {
  drawWhenHidden = false

  update(prey: Prey): Pose {
    return restPose(prey, 'idle')
  }
}
