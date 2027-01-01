import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SafetyStop } from '../src/engine/ascent.ts'

const DT = 0.05
const REMINDER = 'Lúc lên nhớ dừng ở 5 m'
const countdown = (seconds: number) => `Dừng ở 5 m:\u00a0${seconds} giây`

function stay(stop: SafetyStop, depth: number, seconds: number) {
  for (let i = 0; i < Math.round(seconds / DT); i++) stop.update(DT, depth)
}

function diveTo(depth: number, hasTank = true) {
  const stop = new SafetyStop(hasTank)
  stay(stop, depth, 1)
  return stop
}

test('bỏ qua chỗ dừng thì bị phạt, reset thì sạch', () => {
  const stop = diveTo(16)
  stop.update(DT, 0.2)
  assert.equal(stop.missed, false)
  stop.update(DT, 0)
  assert.equal(stop.missed, true)
  assert.equal(stop.prompt(0), null)
  stop.reset(true)
  stay(stop, 0, 1)
  assert.equal(stop.missed, false)
})

test('chưa qua 15 m hoặc không có bình thì không dính luật', () => {
  for (const stop of [diveTo(15), diveTo(30, false)]) {
    assert.equal(stop.prompt(5), null)
    stop.update(DT, 0)
    assert.equal(stop.missed, false)
  }
})

test('dừng đủ 10 giây cộng dồn, ngoài 4-6 m không tính', () => {
  const stop = diveTo(20)
  stay(stop, 6, 4)
  stay(stop, 7, 5)
  stay(stop, 3.9, 5)
  assert.equal(stop.prompt(3.9), countdown(6))
  stay(stop, 4, 5.9)
  assert.equal(stop.prompt(5), countdown(1))
  stay(stop, 5, 0.1)
  assert.equal(stop.prompt(5), null)
  stop.update(DT, 0)
  assert.equal(stop.missed, false)
})

test('qua 15 m thì nhắc vài giây rồi thôi', () => {
  const stop = diveTo(14)
  assert.equal(stop.prompt(14), null)
  stop.update(DT, 15.1)
  assert.equal(stop.prompt(15.1), REMINDER)
  stay(stop, 16, 5)
  assert.equal(stop.prompt(16), null)
})

test('đếm lùi hiện từ 10 m khi đang lên, lơ lửng ở 9 m thì không', () => {
  const stop = diveTo(20)
  stay(stop, 20, 5)
  stop.update(DT, 10.1)
  assert.equal(stop.prompt(10.1), null)
  stop.update(DT, 9)
  assert.equal(stop.prompt(9), countdown(10))
  stop.update(DT, 9)
  assert.equal(stop.prompt(9), null)
  stop.update(DT, 5.9)
  assert.equal(stop.prompt(5.9), countdown(10))
})

test('xuống lại dưới 15 m thì phải dừng lại từ đầu', () => {
  for (const firstStop of [5, 10]) {
    const stop = diveTo(16)
    stay(stop, 5, firstStop)
    stay(stop, 16, 1)
    stay(stop, 5, 9)
    assert.equal(stop.prompt(5), countdown(1))
    stop.update(DT, 0)
    assert.equal(stop.missed, true)
  }
})

test('HUD không tách câu nhắc thành phím và chữ', () => {
  const hudKey = /^([^:]{1,14}): (.+)$/ // chép từ Prompt trong Hud.tsx
  const stop = diveTo(16)
  for (const depth of [16, 5]) {
    const text = stop.prompt(depth)
    assert.ok(text)
    assert.doesNotMatch(text, hudKey)
  }
})
