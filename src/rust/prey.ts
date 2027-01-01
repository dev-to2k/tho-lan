// Luật con vật chạy bằng lõi Rust, cùng cách gọi với preyRules trong src/world/prey.ts.
import type { GrabResult, Hunter, Point, Prey, PreyParams, PreyRules, PreyState } from '../world/prey'
import type { Core } from './core'

const STATES: PreyState[] = ['idle', 'lured', 'retreat', 'flee', 'hidden', 'grabbed', 'caught']
const GRABS: GrabResult[] = ['ok', 'damaged', 'too_low', 'pinched', 'unavailable']
const CATCHES = ['pickup', 'lure', 'back_grab']
/** Hướng và kiểu chạy chỉ motion.ts mới cần: các luật ở đây để Rust tự điền */
const ESCAPE = [NaN, NaN, NaN, NaN, NaN]

/** escape: các ô sau backAngleDeg của Params trong rust/src/prey.rs */
export const numbersOf = (params: PreyParams, escape = ESCAPE) => [
  CATCHES.indexOf(params.catchType),
  ...[
    params.senseRadius, params.alertRate, params.alertDecay, params.facingMultFront, params.facingMultBack, params.lurePokes,
    params.luredOutSec, params.luredCrawlM, params.luredCrawlSec, params.grabMinHeightM, params.fleeSpeed, params.fleeDurationSec,
    params.hideTimeSec, params.backAngleDeg,
  ].map((value) => value ?? NaN),
  ...escape,
]

const NOWHERE: Point = { x: 0, y: 0, z: 0 }

export function writePrey(core: Core, { state, timer, alert, pokes, yaw, home, position }: Prey, hunter: Point, speed = 0, lampOnPrey = false) {
  core.preyRow().set([
    STATES.indexOf(state), timer, alert, pokes, yaw, home.x, home.y, home.z, position.x, position.y, position.z,
    hunter.x, hunter.y, hunter.z, speed, Number(lampOnPrey),
  ])
}

export function createRustPreyRules(core: Core): PreyRules {
  const kinds = new Map<PreyParams, number>()
  const kindOf = (params: PreyParams) => {
    const known = kinds.get(params)
    if (known !== undefined) return known
    const kind = core.addPreyKind(numbersOf(params))
    kinds.set(params, kind)
    return kind
  }

  /** Chép con vật sang Rust, trả về mã loài */
  const send = (prey: Prey, hunter: Point, speed = 0, lampOnPrey = false) => {
    const kind = kindOf(prey.params)
    writePrey(core, prey, hunter, speed, lampOnPrey)
    return kind
  }
  const receive = (prey: Prey) => {
    const row = core.preyRow()
    prey.state = STATES[row[0]]
    prey.timer = row[1]
    prey.alert = row[2]
    prey.pokes = row[3]
    prey.position.x = row[8]
    prey.position.y = row[9]
    prey.position.z = row[10]
  }

  return {
    update(prey: Prey, { position, speed, lampOnPrey }: Hunter, dt: number) {
      const fled = core.updatePrey(send(prey, position, speed, lampOnPrey), dt)
      receive(prey)
      return fled
    },
    poke(prey: Prey) {
      core.pokePrey(send(prey, NOWHERE))
      receive(prey)
    },
    scare(prey: Prey) {
      core.scarePrey(send(prey, NOWHERE))
      receive(prey)
    },
    grab: (prey: Prey, hunter: Point) => GRABS[core.grabPrey(send(prey, hunter))],
  }
}
