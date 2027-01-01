// Ghi hạt của bản JavaScript làm đáp án cho bản Rust: node rust/tests/particles-reference.ts
import { writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import * as THREE from 'three'
import { seeded } from '../../src/world/noise.ts'

// Mã game bỏ đuôi .ts khi import, Node thì bắt phải có
registerHooks({
  resolve: (name, context, next) => next(name.startsWith('.') && !/\.[jt]s$/.test(name) ? `${name}.ts` : name, context),
})
const { Bubbles, SandPuff } = await import('../../src/world/particles.ts')

type Emit = [x: number, y: number, z: number, count: number, spread: number]

function run(particles: InstanceType<typeof Bubbles | typeof SandPuff>, seed: number, emits: Record<number, Emit>, stops: number[]) {
  // Đặt sau khi dựng vì three.js cũng gọi Math.random lúc tạo vật
  Math.random = seeded(seed)
  const geometry = particles.mesh.geometry as THREE.InstancedBufferGeometry
  const lines: string[] = []
  for (let frame = 0; frame <= Math.max(...stops); frame++) {
    if (emits[frame]) {
      const [x, y, z, count, spread] = emits[frame]
      particles.emit(new THREE.Vector3(x, y, z), count, spread)
    }
    particles.update(1 / 60, frame * (1 / 60))
    if (!stops.includes(frame)) continue
    const live = ['aPlace', 'aLook'].flatMap((name) => [...geometry.attributes[name].array.slice(0, geometry.instanceCount * 4)])
    // 9 chữ số là đủ để đọc lại đúng từng bit f32
    lines.push(live.map((n) => +n.toPrecision(9)).join(' '))
  }
  return lines
}

const bubbles = run(new Bubbles(), 21, { 0: [0.3, -20, 1.2, 34, 0.16], 90: [-2, -0.6, 4, 60, 0.7], 200: [5, -9, 0, 190, 0.5] }, [0, 120, 300, 850])
const sand = run(new SandPuff(), 22, { 0: [1, -6, 2, 11, 0.3], 60: [-3, -7.5, 0.5, 14, 0.5], 120: [0, -5, 9, 50, 0.3] }, [0, 100, 180, 270, 320])
writeFileSync(new URL('./particles-reference.txt', import.meta.url), [...bubbles, ...sand].join('\n') + '\n')
