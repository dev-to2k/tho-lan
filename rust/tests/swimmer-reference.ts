// Ghi đường bơi của player.ts làm đáp án cho bản Rust: node rust/tests/swimmer-reference.ts
// Mỗi dòng là một đoạn input giữ nguyên, rồi trạng thái cuối đoạn. Dòng "start" đặt lại người chơi.
import { writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { Player, type Obstacle } from '../../src/engine/player.ts'
import type { InputState } from '../../src/game/types.ts'
import { seeded } from '../../src/world/noise.ts'

const SIZE = 9
const STEP = 5
const EDGE = -20
const round = (n: number) => Math.round(n * 1000) / 1000
const heights = Float32Array.from({ length: SIZE * SIZE }, (_, i) => round(-4 + Math.sin(i * 1.7) * 1.2 - (i % SIZE) * 0.1))

// chép Ground.height của rust/src/ground.rs để hai bên đứng trên cùng một đáy
function ground(x: number, z: number) {
  const u = THREE.MathUtils.clamp((x - EDGE) / STEP, 0, SIZE - 1)
  const v = THREE.MathUtils.clamp((z - EDGE) / STEP, 0, SIZE - 1)
  const column = Math.min(Math.floor(u), SIZE - 2)
  const row = Math.min(Math.floor(v), SIZE - 2)
  const at = (c: number, r: number) => heights[r * SIZE + c]
  const near = at(column, row) * (1 - (u - column)) + at(column + 1, row) * (u - column)
  const far = at(column, row + 1) * (1 - (u - column)) + at(column + 1, row + 1) * (u - column)
  return near * (1 - (v - row)) + far * (v - row)
}

const rock = (x: number, y: number, z: number, radius: number): Obstacle => ({ center: new THREE.Vector3(x, y, z), radius })
const obstacles = [rock(0.3, -2, -3, 1.2), rock(1.4, -2.2, -3.6, 1), rock(-4, -3, 4, 1.5), rock(5, -1, 5, 0.9)]
const STATS = { swimSpeed: 1.4, sprintMult: 1.6, sneakSpeed: 0.6 }

/** số khung, dt, moveX, moveY, vertical, sprint, sneak, lookDX, lookDY, mặt nước */
type Segment = [number, number, number, number, number, number, number, number, number, number]
interface Run {
  start: [number, number, number, number, number]
  segments: Segment[]
}

const repeat = (count: number, segment: Segment) => Array.from({ length: count }, () => segment)
const random = seeded(7)
const pick = (from: number[]) => from[Math.floor(random() * from.length)]
const wander = Array.from({ length: 80 }, (): Segment => [
  10, pick([1 / 60, 1 / 30, 1 / 144, 0.05]), pick([-1, 0, 0.5, 1]), pick([-1, 0, 1, 1, 1]), pick([-1, -0.3, 0, 0, 1]),
  pick([0, 1]), pick([0, 0, 1]), round(random() * 60 - 30), round(random() * 30 - 15), round(random() * 0.2 - 0.1),
])
const runs: Run[] = [
  { start: [0.8, 0.17, 2.2, Math.PI, -0.25], segments: wander },
  // đâm thẳng vào hai tảng đá dính nhau rồi trượt qua
  { start: [0.5, -2.1, 1, 0, 0], segments: [...repeat(24, [10, 1 / 60, 0, 1, 0, 1, 0, 0, 0, 0]), ...repeat(12, [10, 1 / 60, 1, 1, 0, 0, 0, 2, 1, 0])] },
  // lặn chạm đáy, lết theo dốc, rồi thả tay
  { start: [-8, -1, -8, 1, -0.6], segments: [...repeat(24, [10, 1 / 60, 0, 1, -1, 1, 0, -1, 0, 0]), ...repeat(6, [10, 1 / 30, 0, 0, 0, 0, 0, 0, 0, 0])] },
  // ngoi lên, nằm nổi trên sóng, lặn lại
  {
    start: [0, -2, 8, 2, 0.3],
    segments: [
      ...repeat(12, [10, 1 / 60, 0, 0, 1, 0, 0, 0, 0, 0]),
      ...Array.from({ length: 16 }, (_, i): Segment => [10, 1 / 60, 0, 0, 0, 0, 0, 0, 0, round(Math.sin(i * 0.5) * 0.12)]),
      ...repeat(6, [10, 1 / 60, 0, 1, -1, 0, 1, 0, 8, 0]),
    ],
  },
  // bơi ra khỏi từng cạnh của vùng
  ...[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((yaw): Run => ({
    start: [Math.sin(yaw) * -13, -1.5, yaw === 0 ? -6 : Math.cos(yaw) * -16, yaw, 0],
    segments: repeat(12, [10, 1 / 60, 0, 1, 0, 1, 0, 0, 0, 0]),
  })),
]

const camera = new THREE.PerspectiveCamera()
const lines = [[...heights].map(round).join(' '), obstacles.map(({ center, radius }) => [...center.toArray(), radius].join(' ')).join(' ')]
for (const { start, segments } of runs) {
  const player = new Player()
  player.position.set(start[0], start[1], start[2])
  player.yaw = start[3]
  player.pitch = start[4]
  lines.push(`start ${start.join(' ')}`)
  for (const segment of segments) {
    const [frames, dt, moveX, moveY, vertical, sprint, sneak, lookDX, lookDY, wave] = segment
    for (let i = 0; i < frames; i++) {
      const input: InputState = { moveX, moveY, vertical, sprint: !!sprint, sneak: !!sneak, lookDX, lookDY, grab: false, poke: false }
      player.look(input)
      player.move(input, STATS, dt)
      player.keepInside(18, 20, dt)
      player.float(wave, dt)
      player.collide(ground, obstacles, wave)
    }
    player.applyTo(camera, lines.length, 0.02)
    const { x, y, z } = camera.rotation
    const state = [...player.position.toArray(), ...player.velocity.toArray(), player.yaw, player.pitch, camera.position.y, x, y, z]
    lines.push([...segment, ...state].join(' '))
  }
}
writeFileSync(new URL('./swimmer-reference.txt', import.meta.url), lines.join('\n') + '\n')
