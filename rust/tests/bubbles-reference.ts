// Ghi bong bóng của bản JavaScript làm đáp án cho bản Rust.
// Chạy: node rust/tests/bubbles-reference.ts <đường dẫn tới bubbles.js của engine>
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { seeded } from '../../src/world/noise.ts'

const { BubblePhysics } = await import(pathToFileURL(resolve(process.argv[2])).href)

// Dòng chảy và mặt sóng giả, làm tròn f32 vì bản Rust nhận chúng bằng f32
const flow = {
  flowAt(x: number, y: number, z: number, time: number, out: number[]) {
    out[0] = Math.fround(0.2 + 0.1 * Math.sin(z + time))
    out[1] = Math.fround(0.05 * Math.cos(x * 2 - time))
    out[2] = Math.fround(0.1 * Math.sin(y * 3 + time))
  },
}
const surface = (x: number, z: number, time: number) => Math.fround(0.08 * Math.sin(x + 0.5 * z + time))

const pops: number[] = []
const onPop = (...pop: number[]) => pops.push(...pop)
const bubbles = new BubblePhysics({ max: 80, flow, surface, random: seeded(31), onPop })
// 9 chữ số là đủ để đọc lại đúng từng bit f32
const write = (numbers: Iterable<number>) => [...numbers].map((n) => +n.toPrecision(9)).join(' ')

const lines: string[] = []
for (let frame = 0; frame <= 420; frame++) {
  if (frame === 0) bubbles.emit([0.5, -1, 2], 40, { spread: 0.05, size: 0.0035 })
  if (frame === 60) bubbles.emit([-3, -6, 1], 30, { spread: 0.2, size: 0.006 })
  if (frame === 90) bubbles.emit([0, -0.4, 0], 60, { spread: 0.1, size: 0.002 })
  bubbles.update(1 / 60, frame * (1 / 60))
  if ([0, 90, 200, 420].includes(frame)) lines.push(write(bubbles.data.slice(0, bubbles.count * 4)))
}
writeFileSync(new URL('./bubbles-reference.txt', import.meta.url), [...lines, write(pops)].join('\n') + '\n')
