// Ghi đường bơi của bản JavaScript làm đáp án cho bản Rust: node rust/tests/make-reference.ts
import { writeFileSync } from 'node:fs'
import { seeded } from '../../src/world/noise.ts'
import { Flock, type FlockSpec } from '../../src/world/flock.ts'

const spec: FlockSpec = { count: 60, length: 0.24, center: [0, -3, 0], roam: 7, spread: 1.6, speed: 0.8, align: 0.9 }
const lazy: FlockSpec = { count: 40, length: 0.085, center: [5.5, -3, 10], roam: 0, spread: 0.9, speed: 0.22, align: 0.15 }
const FRAMES = [1, 60, 300, 600]

const lines = [spec, lazy].flatMap((one) => {
  const flock = new Flock(one, seeded(100))
  return FRAMES.map((stop, n) => {
    for (let frame = FRAMES[n - 1] ?? 0; frame < stop; frame++) {
      flock.update(frame / 60, 1 / 60, { ground: () => -6, diver: { x: one.center[0] + 1, y: -3, z: one.center[2] } })
    }
    return [...flock.position, ...flock.beat, ...flock.bend].join(' ')
  })
})
writeFileSync(new URL('./flock-reference.txt', import.meta.url), lines.join('\n') + '\n')
