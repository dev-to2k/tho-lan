import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wornParts } from '../src/engine/outfit.ts'

const parts = (...args: Parameters<typeof wornParts>) => [...wornParts(...args)].sort()

test('mở màn chỉ có quần đùi', () => {
  assert.deepEqual(parts([], false), ['hands', 'shorts', 'skin'])
})

test('mua chân vịt thì hiện chân vịt', () => {
  assert.deepEqual(parts(['fins_basic'], false), ['fins', 'hands', 'shorts', 'skin'])
})

test('găng thay bàn tay trần', () => {
  assert.deepEqual(parts(['tool_gloves'], false), ['gloves', 'shorts', 'skin'])
})

test('đồ lặn bó che da, tay, quần và găng', () => {
  assert.deepEqual(parts(['suit_wet', 'tool_gloves'], false), ['suit'])
})

test('chuyến thử Vịnh Sương cho mượn đủ đồ lặn bình', () => {
  assert.deepEqual(parts([], true), ['fins', 'mask', 'suit', 'tank'])
})

test('món chưa có hình thì bỏ qua', () => {
  assert.deepEqual(parts(['tool_lure', 'suit_none'], false), ['hands', 'shorts', 'skin'])
})
