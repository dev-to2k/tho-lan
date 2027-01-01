import assert from 'node:assert/strict'
import test from 'node:test'
import { describeFrames } from '../src/engine/frameReport.ts'

test('chưa đủ khung thì không báo số', () => {
  assert.equal(describeFrames(Array(10).fill(0.016), 1280, 720, 1000), '')
})

test('lấy khung giữa, một lần khựng không làm sai số', () => {
  const frames = [...Array(99).fill(0.02), 2]
  const line = describeFrames(frames, 1280, 720, 450_000)
  assert.match(line, /^Máy này: 20,0 ms mỗi khung \(50 hình\/giây\), lúc chậm 20,0 ms, nét 1280x720, 450 nghìn/)
})
