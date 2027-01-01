import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Flock, type FlockSpec } from '../src/world/flock.ts'
import { avoidRocks } from '../src/world/rocks.ts'

const spec: FlockSpec = { count: 60, length: 0.24, center: [0, -3, 0], roam: 7, spread: 1.6, speed: 0.8, align: 0.9 }
const nobody = { x: 0, y: -3, z: 500 }

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

function swim(flock: Flock, seconds: number, diver = nobody, ground = () => -6, each = () => {}) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    flock.update(t, 1 / 60, { ground, diver })
    each()
  }
}

const eachFish = (flock: Flock) => Array.from({ length: flock.spec.count }, (_, i) => Array.from(flock.position.slice(i * 3, i * 3 + 3)))

test('đàn ở cùng nhau sau một phút, không con nào lạc hay lỗi số', () => {
  const flock = new Flock(spec, seeded(3))
  swim(flock, 60)
  const fish = eachFish(flock)
  assert.ok(fish.flat().every(Number.isFinite))
  const middle = [0, 2].map((axis) => fish.reduce((sum, one) => sum + one[axis], 0) / fish.length)
  const strays = fish.filter(([x, , z]) => Math.hypot(x - middle[0], z - middle[1]) > 6)
  assert.equal(strays.length, 0)
})

test('cá không chui xuống đáy hay nhô khỏi mặt nước', () => {
  const ground = (x?: number) => -4 + Math.sin((x ?? 0) * 0.8) * 1.2
  const flock = new Flock(spec, seeded(5))
  swim(flock, 30, nobody, ground as () => number, () => {
    eachFish(flock).forEach(([x, y]) => assert.ok(y > ground(x) + 0.1 && y < 0))
  })
})

test('thợ lặn lại gần thì cá dạt ra', () => {
  const flock = new Flock({ ...spec, roam: 0 }, seeded(7))
  swim(flock, 5)
  const diver = { x: 0, y: -3, z: 0 }
  swim(flock, 3, diver)
  const close = eachFish(flock).filter(([x, y, z]) => Math.hypot(x, y + 3, z) < 1).length
  assert.ok(close < 4, `còn ${close} con sát người`)
})

test('200 con tính dưới 2 mili giây mỗi khung trên máy thử', () => {
  const flock = new Flock({ ...spec, count: 200 }, seeded(9))
  swim(flock, 1)
  const start = performance.now()
  swim(flock, 2)
  assert.ok((performance.now() - start) / 120 < 2)
})

test('đàn lượn qua đá, không con nào chui vào đá', () => {
  const rocks = [[7, 0], [4, 6], [-6, 2], [0, -8]].map(([x, z]) => ({ center: { x, y: -3, z }, radius: 1 }))
  const flock = new Flock(spec, seeded(9))
  let inside = 0
  swim(flock, 40, nobody, () => -6, () => {
    avoidRocks(flock, rocks, 1 / 60)
    eachFish(flock).forEach(([x, y, z]) => rocks.forEach(({ center }) => (inside += Number(Math.hypot(x - center.x, y - center.y, z - center.z) < 1))))
  })
  assert.equal(inside, 0)
})
