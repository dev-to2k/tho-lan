import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wornParts } from '../src/engine/outfit.ts'

const parts = (...args: Parameters<typeof wornParts>) => [...wornParts(...args)].sort()

test('mở màn chỉ có quần đùi', () => {
  assert.deepEqual(parts('zone_reef', []), ['hands', 'shorts', 'skin'])
})

test('mua chân vịt thì hiện chân vịt', () => {
  assert.deepEqual(parts('zone_reef', ['fins_basic']), ['fins', 'hands', 'shorts', 'skin'])
})

test('găng thay bàn tay trần', () => {
  assert.deepEqual(parts('zone_reef', ['tool_gloves']), ['gloves', 'shorts', 'skin'])
})

test('đồ lặn bó che da, tay, quần và găng', () => {
  assert.deepEqual(parts('zone_reef', ['suit_wet', 'tool_gloves']), ['suit'])
})

test('Vịnh Sương cho mượn đủ đồ lặn bình', () => {
  assert.deepEqual(parts('zone_fjord', []), ['fins', 'mask', 'suit', 'tank'])
})

test('món chưa có hình thì bỏ qua', () => {
  assert.deepEqual(parts('zone_reef', ['tool_lure', 'suit_none']), ['hands', 'shorts', 'skin'])
})
