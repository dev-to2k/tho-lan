import assert from 'node:assert/strict'
import test from 'node:test'
import { bubbleRise, bubbleSwell } from '../src/world/bubble.ts'

test('lên từ 10 m tới mặt nước: thể tích gấp đôi, đường kính gấp 1,26', () => {
  assert.ok(Math.abs(bubbleSwell(20, 10) ** 3 - 2) < 1e-9)
  assert.ok(Math.abs(bubbleSwell(20, 10) - 1.26) < 0.001)
})

test('bọt to nổi nhanh hơn, luôn trong khoảng 0,22 tới 0,7 m/s', () => {
  assert.equal(bubbleRise(0.001), 0.22)
  assert.ok(bubbleRise(0.03) > bubbleRise(0.01))
  assert.equal(bubbleRise(1), 0.7)
})
