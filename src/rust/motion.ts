// Cử động con vật tính bằng lõi Rust (rust/src/motion.rs), cùng cách gọi với các lớp trong src/world/motion.ts.
import { CrabMotion, KingCrabMotion, LobsterMotion, type Motion, type MotionWorld, type Pose } from '../world/motion'
import type { Prey, PreyParams } from '../world/prey'
import type { Core } from './core'
import { numbersOf, writePrey } from './prey'

const CLIPS = ['idle', 'walk', 'alert', 'threat', 'flee', 'buried', 'grabbed']
const STILL = { code: 0, walkSpeed: 1, escape: [0, Math.PI, 0, 1, 0] }

/** Phần quãng chạy hết sức mà tôm búng lùi khi ở trong hang, như LOBSTER.fleeScale trong motion.ts */
const LOBSTER_SCALE = 0.45

/** escape: có tự tìm đường không, hướng chạy so với mặt, hệ số quãng đường, độ vọt, độ dài một cú búng đuôi */
function kindOf(motion: Motion, { fleeSpeed = 1, fleeDurationSec = 1 }: PreyParams) {
  if (motion instanceof LobsterMotion) {
    const scale = Math.min(LOBSTER_SCALE, motion.fleeM / (fleeSpeed * fleeDurationSec))
    return { code: 1, walkSpeed: motion.walkSpeed, escape: [0, Math.PI, scale, 1, 0.45] }
  }
  if (motion instanceof KingCrabMotion) return { ...STILL, code: 2, escape: [0, Math.PI / 2, 1, 1, 0] }
  if (motion instanceof CrabMotion) return { ...STILL, code: 3, escape: [1, 0, 1, 2.2, 0] }
  return STILL
}

class RustMotion implements Motion {
  drawWhenHidden: boolean
  private core: Core
  private original: Motion
  private mover: number | null = null

  constructor(core: Core, original: Motion) {
    this.core = core
    this.original = original
    this.drawWhenHidden = original.drawWhenHidden
  }

  private register({ params }: Prey) {
    const { code, walkSpeed, escape } = kindOf(this.original, params)
    return this.core.addMover(this.core.addPreyKind(numbersOf(params, escape)), code, walkSpeed)
  }

  update(prey: Prey, { hunter }: MotionWorld, dt: number): Pose {
    this.mover ??= this.register(prey)
    writePrey(this.core, prey, hunter)
    this.core.updateMover(this.mover, dt)
    const [, , , , yaw, homeX, homeY, homeZ, x, y, z, , , , , , clip, timeScale, mirror, kicksSand] = this.core.preyRow()
    Object.assign(prey.home, { x: homeX, y: homeY, z: homeZ })
    Object.assign(prey.position, { x, y, z })
    prey.yaw = yaw
    return { clip: CLIPS[clip], timeScale, position: prey.position, yaw, mirror: mirror === 1, kicksSand: kicksSand === 1 }
  }
}

export const createRustMotion = (core: Core, original: Motion): Motion => new RustMotion(core, original)
