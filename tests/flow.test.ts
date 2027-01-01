import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flows, PLANTS } from '../src/world/flow.ts'

const flow = flows.zone_reef

test('nước không tự sinh ra hay mất đi, và không chảy quá 0,5 m/s', () => {
  const at = (x: number, y: number, z: number, t: number) => [...flow.flowAt(x, y, z, t)]
  const e = 0.01
  for (let i = 0; i < 300; i++) {
    const [x, y, z, t] = [i * 0.37 - 60, -1 - (i % 10), i * 0.53 - 90, i * 0.71]
    const spread = at(x + e, y, z, t)[0] - at(x - e, y, z, t)[0] + at(x, y + e, z, t)[1] - at(x, y - e, z, t)[1] + at(x, y, z + e, t)[2] - at(x, y, z - e, t)[2]
    assert.ok(Math.abs(spread / (2 * e)) < 1e-4)
    assert.ok(Math.hypot(...at(x, y, z, t)) < 0.5)
  }
})

test('cây mềm lắc theo nước, trễ hơn cây cứng', () => {
  const lag = (gains: Float32Array) => Math.atan2(gains[9], gains[8]) // sóng lừng đầu tiên, sau bốn xoáy
  assert.ok(lag(flow.plantGains(PLANTS.kelp_short)) > lag(flow.plantGains(PLANTS.grass)))
})

test('thợ lặn bơi qua thì nước bị kéo theo, đứng yên thì nước lặng lại', () => {
  for (let i = 0; i <= 60; i++) flow.setDiver(i / 60, -3, 0, 1 / 60)
  assert.ok(flow.diver.velocity[0] > 0.5)
  for (let i = 0; i < 300; i++) flow.setDiver(1, -3, 0, 1 / 60)
  assert.ok(Math.abs(flow.diver.velocity[0]) < 0.01)
})

test('tốc độ dòng và sóng lắc gần mặt nước khớp bảng thiết kế', () => {
  const design = { zone_reef: [0.1, 0.3], zone_wall: [0.25, 0.1], zone_fjord: [0.15, 0] } as const
  for (const [zone, [speed, surge]] of Object.entries(design)) {
    const { current, modes } = flows[zone as keyof typeof design]
    assert.ok(Math.abs(Math.hypot(...current) - speed) < 0.005)
    const H = flows[zone as keyof typeof design].depth
    const peak = modes.filter(({ speed: s }) => s[3] > 0).reduce((sum, { speed: s }) => sum + Math.hypot(s[0], s[1]) / Math.tanh(s[3] * H), 0)
    assert.ok(Math.abs(peak - surge) < 0.01, `${zone}: ${peak}`)
  }
})
