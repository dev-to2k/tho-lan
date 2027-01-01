import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Core, ITEM_FLOATS } from '../src/rust/core.ts'
import { Flock, type FlockSpec } from '../src/world/flock.ts'
import { avoidRocks, rocksNear } from '../src/world/rocks.ts'
import { seeded } from '../src/world/noise.ts'

const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))
const spec: FlockSpec = { count: 200, length: 0.24, center: [0, -3, 0], roam: 7, spread: 1.6, speed: 0.8, align: 0.9 }
const flatGround = { x: -50, z: -50, step: 100, columns: 2, rows: 2, heights: new Float32Array(4).fill(-6) }
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
/** Thu cả thế giới vào giữa màn hình để không con nào bị lọc */
const SEE_ALL = [1e-6, 0, 0, 0, 0, 1e-6, 0, 0, 0, 0, 1e-6, 0, 0, 0, 0, 1]
const diver = { x: 1, y: -3, z: 0 }

const median = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]

test('đàn cá bản Rust bơi đúng quỹ đạo bản JavaScript trong 10 giây', async () => {
  const core = await Core.load(wasm)
  core.setGround(flatGround)
  core.addSchool({ ...spec, seed: 100, levels: 1, detail: 0, reach: 100 })
  const flock = new Flock(spec, seeded(100))
  for (let frame = 0; frame < 600; frame++) {
    const { instances, extras } = core.frame(frame / 60, 1 / 60, [1, -3, 0], SEE_ALL, 0)
    flock.update(frame / 60, 1 / 60, { ground: () => -6, diver })
    assert.equal(instances.length, 200 * 16)
    for (let i = 0; i < 200; i++) {
      for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(instances[i * 16 + 12 + axis] - flock.position[i * 3 + axis]) < 1e-3)
      assert.ok(Math.abs(extras[i * 4] - flock.beat[i]) < 1e-3)
    }
  }
})

test('cá dạn người lượn quanh đá như bản JavaScript, thân không dựng quá 25 độ', async () => {
  const tame: FlockSpec = { count: 50, length: 0.1, center: [0, -3, 0], roam: 2, spread: 1.3, speed: 0.4, align: 0.25, shy: 0.9 }
  // số tròn trong f32, để hai bản nhận đúng cùng một tảng đá
  const rocks = [[1.5, -3.25, 1, 0.75], [-2, -3, 0.5, 0.625], [0.5, -2.75, -2.25, 0.75], [40, -3, 0, 2]]
  const obstacles = rocks.map(([x, y, z, radius]) => ({ center: { x, y, z }, radius }))
  const core = await Core.load(wasm)
  core.setGround(flatGround)
  core.addSchool({ ...tame, seed: 7, levels: 1, detail: 0, reach: 100 })
  core.setRocks(Float32Array.from(rocks.flat()))
  const flock = new Flock(tame, seeded(7))
  const near = rocksNear(tame, obstacles)
  assert.equal(near.length, 3)
  for (let frame = 0; frame < 600; frame++) {
    const { instances } = core.frame(frame / 60, 1 / 60, [1, -3, 0], SEE_ALL, 0)
    flock.update(frame / 60, 1 / 60, { ground: () => -6, diver })
    avoidRocks(flock, near, 1 / 60)
    for (let i = 0; i < tame.count; i++) {
      for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(instances[i * 16 + 12 + axis] - flock.position[i * 3 + axis]) < 1e-3, `khung ${frame}, con ${i}`)
      const [x, y, z] = instances.subarray(i * 16 + 8, i * 16 + 11)
      assert.ok(Math.abs(y) / Math.hypot(x, y, z) < 0.4227)
    }
  }
})

test('cá ở ngoài khung nhìn thì không có trong danh sách vẽ', async () => {
  const core = await Core.load(wasm)
  core.setGround(flatGround)
  core.addSchool({ ...spec, seed: 1, levels: 1, detail: 0, reach: 100 })
  const behind = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1]
  assert.equal(core.frame(0, 1 / 60, [1, -3, 0], behind, 0).draws.length, 0)
})

test('lọc vật: bỏ vật ngoài khung nhìn và quá xa, chọn đúng mức chi tiết', async () => {
  const core = await Core.load(wasm)
  const item = (x: number, near: number, middle: number, reach: number) => {
    const values = new Float32Array(ITEM_FLOATS)
    values.set(IDENTITY)
    values.set([x, 0, 0], 12)
    values.set([0.1, 0.2, 0.3, 1, x, 0, 0, 0.05, near, middle, reach], 16)
    return values
  }
  // khung nhìn là khối [-1, 1]; mắt ở gốc
  const items = [item(0.2, 1, 2, 3), item(0.5, 0.1, 2, 3), item(0.6, 0.1, 0.2, 3), item(0.7, 0.1, 0.2, 0.3), item(1.5, 1, 2, 3), item(1.04, 9, 9, 9)]
  const batch = core.addBatch(3, Float32Array.from(items.flatMap((values) => [...values])))
  const { draws, instances, extras } = core.frame(0, 0, [0, 0, 0], IDENTITY, 0)
  const rows = Array.from({ length: draws.length / 8 }, (_, i) => [draws[i * 8], draws[i * 8 + 4], draws[i * 8 + 5]])
  assert.deepEqual(rows, [[batch * 4, 0, 2], [batch * 4 + 1, 2, 1], [batch * 4 + 2, 3, 1]])
  const shown = Array.from({ length: 4 }, (_, i) => +instances[i * 16 + 12].toFixed(2))
  assert.deepEqual(shown, [0.2, 1.04, 0.5, 0.6])
  assert.ok(Math.abs(extras[2] - 0.3) < 1e-6)
})

test('máy vẽ chậm: co ngưỡng thì đổi sang bản nhẹ và ẩn sớm hơn, lô khác giữ nguyên', async () => {
  const core = await Core.load(wasm)
  const values = new Float32Array(ITEM_FLOATS)
  values.set(IDENTITY)
  values.set([0.5, 0, 0, 0.05, 0.6, 0.9, 1.2], 20)
  const [scenery, shadows] = [core.addBatch(3, values), core.addBatch(3, values)]
  const meshes = () => {
    const { draws } = core.frame(0, 0, [0, 0, 0], IDENTITY, 0)
    return Array.from({ length: draws.length / 8 }, (_, i) => draws[i * 8])
  }
  assert.deepEqual(meshes(), [scenery * 4, shadows * 4])
  core.setDetailScale(scenery, 0.7)
  assert.deepEqual(meshes(), [scenery * 4 + 1, shadows * 4])
  core.setDetailScale(scenery, 0.4)
  assert.deepEqual(meshes(), [shadows * 4])
})

test('ngưỡng gần là số âm thì không bao giờ dùng mức 0', async () => {
  const core = await Core.load(wasm)
  const values = new Float32Array(ITEM_FLOATS)
  values.set(IDENTITY)
  values.set([0.5, 0, 0, 0.05, -2, 3, 3], 20)
  const batch = core.addBatch(2, values)
  assert.equal(core.frame(0, 0, [0, 0, 0], IDENTITY, 0).draws[0], batch * 4 + 1)
})

test('đổi mức êm: có khoảng chừa, hai bản tan vào nhau, nhảy chỗ thì đổi ngay', async () => {
  const core = await Core.load(wasm)
  const values = new Float32Array(ITEM_FLOATS)
  values.set(IDENTITY)
  values.set([0.1, 0.2, 0.3, 1, 0, 0, 0, 0.6, 1, 2, 3], 16)
  const batch = core.addBatch(2, values)
  const fades = core.smoothBatch(batch, 0.4, true)
  const frame = (time: number, x: number) => {
    const { draws, extras } = core.frame(time, 0, [x, 0, 0], IDENTITY, 0)
    return Array.from({ length: draws.length / 8 }, (_, i) => [draws[i * 8], +extras[draws[i * 8 + 4] * 4 + 3].toFixed(2)])
  }
  assert.deepEqual(frame(0, 0.9), [[batch * 4, 1]])
  assert.deepEqual(frame(1, 1.05), [[batch * 4, 1]], 'vừa qua ngưỡng thì giữ nguyên')
  frame(2, 1.1)
  assert.deepEqual(frame(2.1, 1.1), [[fades * 4, -0.25], [fades * 4 + 1, 0.25]])
  assert.deepEqual(frame(2.5, 1.1), [[batch * 4 + 1, 1]])
  assert.deepEqual(frame(3, 0.9).map(([mesh]) => mesh), [fades * 4, fades * 4 + 1], 'lại gần thì đổi ngay, không chừa')
  frame(4, 2.95)
  frame(5, 3.3)
  assert.deepEqual(frame(5.1, 3.3), [[fades * 4 + 1, -0.25]], 'quá xa thì tan đi một mình')
  assert.deepEqual(frame(5.6, 3.3), [])
  assert.deepEqual(frame(6, 0.5), [[batch * 4, 1]], 'nhảy chỗ')
})

test('mức xa lác đác vài vật thì vẽ chung với bản nét hơn', async () => {
  const core = await Core.load(wasm)
  const item = (x: number) => {
    const values = new Float32Array(ITEM_FLOATS)
    values.set(IDENTITY)
    values.set([x, 0, 0, 0.05, 0.3, 0.6, 9], 20)
    return [...values]
  }
  const batch = core.addBatch(3, Float32Array.from([0.1, 0.4, 0.7].flatMap(item)))
  const rows = () => {
    const { draws } = core.frame(0, 0, [0, 0, 0], IDENTITY, 0)
    return Array.from({ length: draws.length / 8 }, (_, i) => [draws[i * 8] - batch * 4, draws[i * 8 + 5]])
  }
  core.setTriangles(batch, [9000, 3000, 1000])
  assert.deepEqual(rows(), [[0, 1], [1, 2]])
  core.setTriangles(batch, [4000, 3000, 1000])
  assert.deepEqual(rows(), [[0, 3]])
})

test('lượt bóng: giữ vật nằm ngoài khung nhìn nhưng đổ bóng vào vùng, bỏ lô không đổ bóng', async () => {
  const core = await Core.load(wasm)
  const item = (x: number) => {
    const values = new Float32Array(ITEM_FLOATS)
    values.set(IDENTITY)
    values.set([x, 0, 0], 12)
    values.set([x, 0, 0, 0.05, 100, 100, 100], 20)
    return [...values]
  }
  const items = Float32Array.from([0, 3, 9].flatMap(item))
  const batch = core.addBatch(1, items, true)
  core.addBatch(1, items)
  assert.equal(core.frame(0, 0, [0, 0, 0], IDENTITY, 0).shadowDraws.length, 0)
  const sun = IDENTITY.map((n, i) => (i < 12 ? n / 4 : n))
  core.setShadow(sun, 4)
  const { draws, shadowDraws, instances } = core.frame(0, 0, [0, 0, 0], IDENTITY, 0)
  assert.deepEqual([draws[0], draws[5]], [batch * 4, 1])
  assert.deepEqual([...shadowDraws.slice(0, 1), ...shadowDraws.slice(4, 6), shadowDraws.length], [batch * 4, 1, 2, 8])
  assert.deepEqual([instances[16 + 12], instances[32 + 12]], [0, 3])
})

test('đo: 200 con, 120 khung, trung vị của 9 lượt', async () => {
  const core = await Core.load(wasm)
  core.setGround(flatGround)
  core.addSchool({ ...spec, seed: 9, levels: 1, detail: 0, reach: 100 })
  const flock = new Flock(spec, seeded(9))
  const time = (step: (t: number) => void) =>
    median(Array.from({ length: 9 }, (_, run) => {
      const start = performance.now()
      for (let frame = 0; frame < 120; frame++) step(run * 2 + frame / 60)
      return (performance.now() - start) / 120
    }))
  const js = time((t) => flock.update(t, 1 / 60, { ground: () => -6, diver }))
  const rust = time((t) => core.frame(t, 1 / 60, [1, -3, 0], SEE_ALL, 0))
  console.log(`mỗi khung: JavaScript ${js.toFixed(4)} ms, Rust ${rust.toFixed(4)} ms (kèm dựng ma trận vẽ)`)
})
