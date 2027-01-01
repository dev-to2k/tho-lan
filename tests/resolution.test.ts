import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AdaptiveResolution } from '../src/engine/resolution.ts'

const run = (resolution: AdaptiveResolution, ms: number, frames: number) => {
  for (let i = 0; i < frames; i++) resolution.sample(ms / 1000)
}

test('đạt 33 ms thì giữ nguyên độ phân giải cao', () => {
  const resolution = new AdaptiveResolution(2)
  run(resolution, 33.4, 2000)
  assert.equal(resolution.value, 2)
})

test('máy chậm thì hạ dần nhưng không xuống dưới 1', () => {
  const resolution = new AdaptiveResolution(2)
  run(resolution, 60, 45)
  assert.ok(resolution.value < 2 && resolution.value > 1.5)
  run(resolution, 60, 2000)
  assert.equal(resolution.value, 1)
})

test('hết chậm thì tự lên lại mức cao', () => {
  const resolution = new AdaptiveResolution(2)
  run(resolution, 60, 45)
  run(resolution, 16.7, 45 * 40)
  assert.equal(resolution.value, 2)
})

test('vài khung khựng lúc tải không làm hạ hình', () => {
  const resolution = new AdaptiveResolution(2)
  for (let i = 0; i < 200; i++) resolution.sample(i % 10 === 0 ? 0.2 : 0.0167)
  assert.equal(resolution.value, 2)
})

test('máy tính màn thường vẫn lùi được khi quá chậm', () => {
  const resolution = new AdaptiveResolution(1)
  run(resolution, 60, 2000)
  assert.equal(resolution.value, 0.6)
})
