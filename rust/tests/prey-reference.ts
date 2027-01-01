// Ghi cách con vật phản ứng ở bản JavaScript làm đáp án cho bản Rust: node rust/tests/prey-reference.ts
import { writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { createServer } from 'vite'
import { SPECIES } from '../../src/game/balance.ts'
import { CrabMotion, LobsterMotion, type MotionWorld } from '../../src/world/motion.ts'
import { createPrey, grabPrey, pokePrey, scare, updatePrey, type Point, type Prey, type PreyParams } from '../../src/world/prey.ts'

const DT = 1 / 30
const SAMPLE_EVERY = 20
const STATES = ['idle', 'lured', 'retreat', 'flee', 'hidden', 'grabbed', 'caught']
const GRABS = ['ok', 'damaged', 'too_low', 'pinched', 'unavailable']
const CATCHES = ['pickup', 'lure', 'back_grab']
const FIELDS = [
  'senseRadius', 'alertRate', 'alertDecay', 'facingMultFront', 'facingMultBack', 'lurePokes', 'luredOutSec', 'luredCrawlM',
  'luredCrawlSec', 'grabMinHeightM', 'fleeSpeed', 'fleeDurationSec', 'hideTimeSec', 'backAngleDeg',
] as const

// Bộ số của ghẹ trong tests/motion.test.ts: nhánh này chưa có ghẹ trong poc.json. Bỏ alertDecay để thử số mặc định
const BLUE_CRAB = {
  catchType: 'back_grab', holdTime: 0.4, senseRadius: 4, alertRate: 1,
  fleeSpeed: 2.8, fleeDurationSec: 1.8, hideTimeSec: 12, backAngleDeg: 110,
}

type Mover = (prey: Prey, world: MotionWorld) => void

interface Kind {
  params: PreyParams
  /** dashes, escape_angle, escape_scale, escape_power, flip_sec */
  escape: number[]
  mover: () => Mover
}

// creatures.ts là bản đang chạy trong game, import kiểu Vite nên phải nạp qua Vite
// assets.ts hỏi loại màn hình ngay lúc nạp
Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) } })
const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null } })
const { Creature } = await vite.ssrLoadModule('/src/world/creatures.ts')
const live = (species: string) => () => {
  let creature: InstanceType<typeof Creature> | null = null
  return (prey: Prey, world: MotionWorld) => {
    creature ??= new Creature(species, prey, 1, new THREE.Object3D(), [])
    creature.update(DT, () => -99, world.hunter)
  }
}
const moved = (create: () => CrabMotion | LobsterMotion) => () => {
  const motion = create()
  return (prey: Prey, world: MotionWorld) => {
    const pose = motion.update(prey, world, DT)
    mirrored = pose.mirror
  }
}
let mirrored = false

const KINDS: Record<string, Kind> = {
  shell: { params: SPECIES.top_shell, escape: [0, Math.PI, 1, 1, 0], mover: live('top_shell') },
  lobster: { params: SPECIES.green_lobster, escape: [0, Math.PI, 0.45, 1, 0.45], mover: moved(() => new LobsterMotion(0.4)) },
  live_lobster: { params: SPECIES.green_lobster, escape: [0, Math.PI, 0.45, 1, 0], mover: live('green_lobster') },
  king_crab: { params: SPECIES.king_crab, escape: [0, Math.PI / 2, 1, 1, 0], mover: live('king_crab') },
  blue_crab: { params: BLUE_CRAB, escape: [1, 0, 1, 2.2, 0], mover: moved(() => new CrabMotion(true)) },
}

type Act = 'none' | 'poke' | 'grab' | 'bag'
/** Giây, chỗ tới [cách bao xa, lệch bao nhiêu độ so với mặt, cao hơn bao nhiêu], việc làm ở khung cuối, đèn rọi trúng */
type Step = [seconds: number, place: [number, number, number], act?: Act, lamp?: boolean]

interface Scene {
  name: string
  kind: string
  from: [number, number, number]
  steps: Step[]
  /** Cát chỉ có trong z > min và |x| < side */
  sand?: [min: number, side: number]
  yaw?: number
}

const BEHIND = 180
const SCENES: Scene[] = [
  { name: 'dụ tôm rồi chộp từ trên', kind: 'lobster', from: [3, 20, 0.5], steps: [[20, [1.2, 20, 0.5], 'poke'], [1, [1.2, 20, 0.5], 'poke'], [2, [1.2, 10, 0.5], 'grab'], [1, [1.2, 10, 0.5], 'bag'], [0.5, [1.2, 10, 0.5]]] },
  { name: 'dụ tôm rồi bỏ mặc', kind: 'lobster', from: [1.5, 0, 0.5], steps: [[1, [1.5, 0, 0.5], 'poke'], [1, [1.5, 0, 0.5], 'poke'], [7, [1.5, 0, 0.5]], [1, [1.5, 0, 0.5], 'poke'], [1, [1.5, 0, 0.5]]] },
  { name: 'dụ tôm rồi chộp quá thấp', kind: 'lobster', from: [1.5, 0, 0.1], steps: [[1, [1.5, 0, 0.1], 'poke'], [1, [1.5, 0, 0.1], 'poke'], [2, [1.5, 0, 0.1], 'grab'], [15, [1.5, 0, 0.1]]] },
  { name: 'chộp tôm khi chưa dụ', kind: 'lobster', from: [1, 0, 0.5], steps: [[1, [1, 0, 0.5], 'grab'], [1, [1, 0, 0.5]]] },
  { name: 'bơi nhanh tới trước mặt tôm', kind: 'lobster', from: [6, 0, 1], steps: [[2.5, [1, 0, 0.3]], [14, [5, 0, 1]]] },
  { name: 'bơi nhanh tới sau lưng tôm', kind: 'lobster', from: [6, BEHIND, 1], steps: [[3, [1, BEHIND, 0.3]], [3, [6, BEHIND, 0.3]]] },
  { name: 'tôm nghi rồi nguôi', kind: 'lobster', from: [5, 40, 0.5], steps: [[1.8, [2.4, 40, 0.5]], [6, [2.4, 40, 0.5]]] },
  { name: 'rọi đèn, tới chậm', kind: 'lobster', from: [3, 30, 0.5], steps: [[6, [1.5, 30, 0.5], 'none', true], [3, [1.5, 30, 0.5], 'none', true], [1, [1.5, 30, 0.5]]] },
  { name: 'tôm chạy kiểu đang dùng trong game', kind: 'live_lobster', from: [6, 15, 1], steps: [[2.5, [1, 15, 0.3]], [14, [5, 15, 1]]] },
  { name: 'ghẹ: áp sát chậm từ sau rồi bắt', kind: 'blue_crab', from: [3, BEHIND, 0.5], steps: [[20, [0.6, BEHIND, 0.3], 'grab'], [1, [0.6, BEHIND, 0.3], 'bag'], [0.5, [0.6, BEHIND, 0.3]]] },
  { name: 'ghẹ nghi rồi nguôi', kind: 'blue_crab', from: [5, 40, 0.5], steps: [[1.8, [2.4, 40, 0.5]], [6, [2.4, 40, 0.5]]] },
  { name: 'ghẹ: bắt từ trước bị kẹp', kind: 'blue_crab', from: [1, 30, 0.3], steps: [[1, [1, 30, 0.3], 'grab'], [15, [1, 30, 0.3]]] },
  { name: 'ghẹ: bơi nhanh tới, rồi đuổi tiếp tới chỗ mới', kind: 'blue_crab', from: [6, -50, 1], steps: [[2.5, [1, -50, 0.3]], [14, [1, -50, 0.3]], [2, [5, 130, 0.3]], [3, [5, 130, 0.3]]] },
  { name: 'ghẹ: bơi nhanh từ sau lưng', kind: 'blue_crab', from: [6, 160, 1], steps: [[3, [1, 160, 0.3]], [3, [5, 160, 0.3]]] },
  { name: 'ghẹ: đá chặn lối chạy', kind: 'blue_crab', from: [1, 0, 0.3], sand: [-1, 8], yaw: 0, steps: [[0.5, [1, 0, 0.3], 'grab'], [3, [1, 0, 0.3]]] },
  { name: 'ghẹ: đá ở xa, chỉ cần lệch nhẹ', kind: 'blue_crab', from: [1, 0, 0.3], sand: [-4.2, 99], yaw: 0, steps: [[0.5, [1, 0, 0.3], 'grab'], [3, [1, 0, 0.3]]] },
  { name: 'ghẹ: bị vây kín', kind: 'blue_crab', from: [1, 0, 0.3], sand: [-1, 0], steps: [[0.5, [1, 0, 0.3], 'grab'], [3, [1, 0, 0.3]]] },
  { name: 'cua hoàng đế: bơi nhanh tới', kind: 'king_crab', from: [6, 10, 1], steps: [[2.5, [1, 10, 0.3]], [1, [1, 10, 0.3]], [6, [3, 10, 0.3]], [12, [3, 10, 0.3]]] },
  { name: 'cua hoàng đế: ranh giới góc bị kẹp', kind: 'king_crab', from: [1, 90, 0.5], steps: [[8, [1, 130, 0.5], 'grab'], [1, [1, 130, 0.5]]] },
  { name: 'nhặt ốc', kind: 'shell', from: [5, 0, 1], steps: [[2, [0.5, 0, 0.3], 'grab'], [1, [0.5, 0, 0.3], 'bag'], [0.3, [0.5, 0, 0.3]]] },
]

const HOME = { x: 3.5, y: -6.2, z: -2.25 }

function placeOf([distance, degrees, height]: [number, number, number], yaw: number): Point {
  const angle = yaw + (degrees * Math.PI) / 180
  return { x: HOME.x + Math.sin(angle) * distance, y: HOME.y + height, z: HOME.z + Math.cos(angle) * distance }
}

/** Như Hunt.finishGrab và Hunt.poke */
function perform(act: Act, prey: Prey, hunter: Point) {
  if (act === 'poke') pokePrey(prey)
  if (act === 'bag') prey.state = 'caught'
  if (act !== 'grab') return
  const result = grabPrey(prey, hunter)
  if (result === 'too_low' || result === 'pinched') scare(prey)
  else if (result !== 'unavailable') prey.state = 'grabbed'
}

function play({ name, kind, from, steps, sand = [-1e9, 1e9], yaw = 0.7 }: Scene) {
  const { params, escape, mover } = KINDS[kind]
  const prey = createPrey({ ...params }, { ...HOME }, yaw)
  const move = mover()
  const hunter = placeOf(from, yaw)
  mirrored = false
  const isSand = (x: number, z: number) => z - HOME.z > sand[0] && Math.abs(x - HOME.x) < sand[1]
  const numbers = [CATCHES.indexOf(params.catchType), ...FIELDS.map((field) => params[field] ?? NaN), ...escape]
  const lines = [
    `scene ${name}`,
    `params ${numbers.join(' ')}`,
    `start ${[HOME.x, HOME.y, HOME.z, yaw, hunter.x, hunter.y, hunter.z, ...sand].join(' ')}`,
  ]
  let frame = 0
  let last = ''
  let target = { ...hunter }
  for (const [seconds, place, act = 'none', lamp = false] of steps) {
    const count = Math.round(seconds / DT)
    const start = target
    target = placeOf(place, yaw)
    const velocity = [target.x - start.x, target.y - start.y, target.z - start.z].map((way) => way / (count * DT))
    const speed = Math.hypot(...velocity)
    lines.push(`step ${[count, ...velocity, speed, Number(lamp), act].join(' ')}`)
    for (let i = 1; i <= count; i++) {
      hunter.x += velocity[0] * DT
      hunter.y += velocity[1] * DT
      hunter.z += velocity[2] * DT
      const fled = updatePrey(prey, { position: hunter, speed, lampOnPrey: lamp }, DT)
      if (i === count) perform(act, prey, hunter)
      move(prey, { hunter, isSand })
      const grab = grabPrey(prey, hunter)
      const exact = [STATES.indexOf(prey.state), GRABS.indexOf(grab), prey.pokes, Number(fled), Number(prey.state === 'flee' && mirrored)].join(' ')
      // mọi lần đổi trạng thái đều được ghi, nên bản Rust so được ở từng khung
      if (exact !== last || frame % SAMPLE_EVERY === 0) {
        const { x, y, z } = prey.position
        const close = [prey.timer, prey.alert, x, y, z, prey.yaw].map((n) => Number(n.toFixed(11)))
        lines.push(`at ${frame} ${exact} ${close.join(' ')}`)
      }
      last = exact
      frame++
    }
  }
  return lines
}

writeFileSync(new URL('./prey-reference.txt', import.meta.url), SCENES.flatMap(play).join('\n') + '\n')
await vite.close()
