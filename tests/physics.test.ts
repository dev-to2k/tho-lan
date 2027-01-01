import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bodySpec } from '../src/game/physics.ts'
import type { CatchItem } from '../src/game/types.ts'
import { BodyPhysics } from '../src/rust/physics.ts'

const wasm = readFileSync(new URL('../src/rust/physics.wasm', import.meta.url))
const still = () => ({ x: 0, y: 0, z: 0 })
const noKeys = { sneak: false, grab: false }

interface Swim {
  depth: number
  seconds: number
  gear?: string[]
  bag?: CatchItem[]
  wish?: { x: number; y: number; z: number }
  rate?: number
  keys?: typeof noKeys
}

async function swim({ depth, seconds, gear = [], bag = [], wish = still(), rate = 60, keys = noKeys }: Swim) {
  const body = await BodyPhysics.load(wasm)
  body.setSpec(bodySpec(gear, bag, keys))
  const position = { x: 0, y: -depth, z: 0 }
  const velocity = still()
  for (let i = 0; i < seconds * rate; i++) body.swim(position, velocity, wish, 1.9, 1 / rate)
  return { ...position, rise: position.y + depth, speed: Math.hypot(velocity.x, velocity.y, velocity.z) }
}

const lobsters: CatchItem[] = [1, 2, 3, 4].map((id) => ({ id, species: 'green_lobster', weightKg: 1, damaged: false }))

test('bảng vật lý: Bảy quần đùi nổi 3,3 kg ở mặt nước, đứng yên ở 10 mét', () => {
  const { gas, deadWeight } = bodySpec([], [], noKeys)
  const lift = (depth: number) => (1.025 * gas) / (1 + depth / 10) - deadWeight
  assert.ok(Math.abs(lift(0) - 3.3) < 0.05)
  assert.ok(Math.abs(lift(10)) < 0.05)
  assert.ok(lift(20) < -1)
})

test('người mới buông phím 10 giây ở 2 tới 10 mét lệch dưới 0,5 mét, kể cả đang mang 4 kg tôm', async () => {
  for (const depth of [2, 3, 5, 7, 10]) {
    for (const bag of [[], lobsters]) {
      const { rise } = await swim({ depth, seconds: 10, bag })
      assert.ok(Math.abs(rise) < 0.5, `${depth} m lệch ${rise.toFixed(2)} m`)
    }
  }
})

test('đồ lặn bình: áo phao giữ đứng yên ở mọi độ sâu', async () => {
  for (const gear of [['suit_wet', 'tank_small'], ['suit_dry', 'tank_twin']]) {
    for (const depth of [3, 14.5, 30]) assert.ok(Math.abs((await swim({ depth, seconds: 10, gear })).rise) < 0.1)
  }
})

test('tới gần đúng tốc độ trong bảng kinh tế, đồ nặng hơn thì lên tốc chậm hơn', async () => {
  const wish = { x: 1.9, y: 0, z: 0 }
  const light = await swim({ depth: 10, seconds: 0.5, wish })
  const heavy = await swim({ depth: 10, seconds: 0.5, wish, gear: ['suit_wet'] })
  assert.ok((await swim({ depth: 10, seconds: 8, wish })).speed > 1.88)
  assert.ok(heavy.speed < light.speed)
})

test('máy 30 và 144 hình mỗi giây bơi tới cùng một chỗ', async () => {
  const wish = { x: 1, y: -0.5, z: 0.5 }
  const [slow, fast] = await Promise.all([30, 144].map((rate) => swim({ depth: 3, seconds: 5, wish, rate })))
  for (const axis of ['x', 'y', 'z'] as const) assert.ok(Math.abs(slow[axis] - fast[axis]) < 0.03, `${slow[axis]} ${fast[axis]}`)
})

test('đo: một khung vật lý', async () => {
  const start = performance.now()
  await swim({ depth: 5, seconds: 300, wish: { x: 1, y: 0, z: 0 } })
  const each = (performance.now() - start) / (300 * 60)
  console.log(`mỗi khung ${each.toFixed(4)} ms`)
  assert.ok(each < 0.2)
})
