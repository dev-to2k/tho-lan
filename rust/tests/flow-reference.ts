// Ghi vận tốc nước và đường bơi có đá, có dòng của bản JavaScript làm đáp án cho bản Rust:
// node rust/tests/flow-reference.ts <thư mục engine-flow>
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { seeded } from '../../src/world/noise.ts'
import { Flock, type FlockSpec } from '../../src/world/flock.ts'

const engine = process.argv[2]
if (!engine) throw new Error('Thiếu đường dẫn tới thư mục engine-flow')
const load = (file: string) => import(pathToFileURL(resolve(engine, 'src', file)).href)
const { Flow, FLOW_ZONES } = await load('flow.js')
const { SchoolForces } = await load('school.js')

type Zone = (typeof FLOW_ZONES)[string]
const write = (name: string, lines: number[][]) =>
  writeFileSync(new URL(name, import.meta.url), lines.map((line) => line.join(' ')).join('\n') + '\n')
const zoneLine = (zone: Zone) => {
  const flow = new Flow(zone)
  return [flow.depth, ...flow.current, flow.eddies, ...flow.modes.flatMap((m: { wave: number[]; speed: number[] }) => [...m.wave, ...m.speed])]
}

// Mỗi vùng hai dòng: bảng sóng, rồi các mẫu x y z giờ vx vy vz. Mẫu thứ n đo sau n + 1 lần setDiver.
const random = seeded(7)
const between = (a: number, b: number) => a + random() * (b - a)
write('./flow-reference.txt', (Object.values(FLOW_ZONES) as Zone[]).flatMap((zone) => {
  const flow = new Flow(zone)
  const samples = Array.from({ length: 200 }, (_, n) => {
    // Cứ 50 khung thợ lặn lại bị đặt sang chỗ khác
    const diver = [Math.floor(n / 50) * 20 + n * 0.03, -3 - n * 0.01, n * 0.02]
    flow.setDiver(...diver, 1 / 60)
    const near = n % 2 === 0
    const at = near ? diver.map((d) => d + between(-1, 1)) : [between(-90, 90), between(-zone.depth - 1, 1), between(-90, 90)]
    const time = between(0, near ? 60 : 3600)
    return [...at, time, ...flow.flowAt(...at, time)]
  })
  return [zoneLine(zone), samples.flat()]
}))

// Dòng 1 và 2: bảng sóng hai vùng. Dòng 3: đá. Rồi mỗi đàn một dòng cho từng mốc khung hình.
const reef = FLOW_ZONES.zone_reef
const strong = { ...reef, current: [0.25, 0] }
const rocks = [0, 1, 2, 3, 4].map((i) => ({ center: { x: Math.cos(i * 1.257) * 6, y: -4, z: Math.sin(i * 1.257) * 6 }, radius: 1.3 }))
const shoal: FlockSpec = { count: 40, length: 0.24, center: [0, -4, 0], roam: 6, spread: 1.8, speed: 0.8, align: 0.9 }
const lazy: FlockSpec = { count: 40, length: 0.085, center: [4, -3, 0], roam: 0, spread: 0.9, speed: 0.22, align: 0.15 }
const FRAMES = [1, 60, 300]
const paths = [[shoal, reef], [lazy, strong]].flatMap(([spec, zone]) => {
  const flock = new Flock(spec, seeded(3))
  const flow = new Flow(zone)
  const forces = new SchoolForces({ obstacles: rocks, flow })
  return FRAMES.map((stop, n) => {
    for (let frame = FRAMES[n - 1] ?? 0; frame < stop; frame++) {
      const diver = { x: 8 - frame * 0.02, y: -3.5, z: 0.5 }
      flow.setDiver(diver.x, diver.y, diver.z, 1 / 60)
      flock.update(frame / 60, 1 / 60, { ground: () => -8, diver })
      forces.apply(flock, frame / 60, 1 / 60)
    }
    return [...flock.position, ...flock.velocity, ...flock.beat, ...flock.bend].map((x) => +x.toPrecision(9))
  })
})
write('./school-forces-reference.txt', [zoneLine(reef), zoneLine(strong), [...new SchoolForces({ obstacles: rocks }).rocks], ...paths])
