import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BodyPhysics, type BodySpec } from '../src/rust/physics.ts'

const wasm = readFileSync(new URL('../src/rust/physics.wasm', import.meta.url))
const real: BodySpec = { mass: 80, gas: 6, neutralDepth: 10, dragArea: 0.06, buoyancyFelt: 1, pushBoost: 1, currentFelt: 1, settle: 0 }
const still = () => ({ x: 0, y: 0, z: 0 })

test('vật lý bản Rust: nổi ở chỗ nông, chìm ở chỗ sâu, đúng tốc độ giới hạn', async () => {
  const body = await BodyPhysics.load(wasm)
  body.setSpec(real)
  const fall = (depth: number) => {
    const velocity = still()
    for (let i = 0; i < 3600; i++) body.step(velocity, still(), { current: still(), depth, load: 0 }, 1 / 60)
    return velocity.y
  }
  const squeeze = (depth: number) => 101325 / (101325 + 1025 * 9.81 * depth)
  const terminal = Math.sqrt((1025 * 9.81 * 0.006 * (squeeze(10) - squeeze(30))) / (0.5 * 1025 * 0.06))
  assert.ok(fall(2) > 0.1)
  assert.ok(Math.abs(fall(30) + terminal) < 0.005)
})

test('thả phím thì lướt thêm một đoạn theo lực cản bình phương', async () => {
  const body = await BodyPhysics.load(wasm)
  body.setSpec(real)
  const velocity = { x: 1.5, y: 0, z: 0 }
  for (let i = 0; i < 180; i++) body.step(velocity, still(), { current: still(), depth: 10, load: 0 }, 1 / 60)
  assert.ok(Math.abs(velocity.x - 1.5 / (1 + (30.75 * 1.5 * 3) / 80)) < 1e-9)
})

test('đo: một khung vật lý tốn bao lâu', async () => {
  const body = await BodyPhysics.load(wasm)
  body.setSpec(real)
  const velocity = still()
  const around = { current: still(), depth: 5, load: 0 }
  const start = performance.now()
  for (let i = 0; i < 20000; i++) body.step(velocity, { x: 1, y: 0, z: 0 }, around, 1 / 60)
  const each = (performance.now() - start) / 20000
  console.log(`mỗi khung ${(each * 1000).toFixed(2)} phần triệu giây`)
  assert.ok(each < 0.1)
})
