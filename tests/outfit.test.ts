import assert from 'node:assert/strict'
import { test } from 'node:test'
import { proParts, wornParts } from '../src/engine/outfit.ts'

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

test('đeo kính cũ, có kính mới thì cất kính cũ', () => {
  assert.deepEqual(parts(['mask_old'], false), ['hands', 'mask_old', 'shorts', 'skin'])
  assert.ok(!wornParts(['mask_old'], true).has('mask_old'))
})

test('mỗi phần chỉ mặc món xịn nhất', () => {
  const pro = proParts(['tank_small', 'tank_big', 'tank_twin', 'fins_basic', 'fins_pro'])
  assert.deepEqual([...pro].sort(), [
    ['fins', 'fins_pro'],
    ['tank', 'tank_twin'],
  ])
})

test('đồ thường không cần tải hình xịn', () => {
  assert.equal(proParts(['fins_basic', 'suit_wet', 'tank_small']).size, 0)
})

test('thùng lưới và túi nâng có hình riêng, có cả hai thì đeo túi nâng', () => {
  assert.equal(proParts(['bag_crate']).get('bag'), 'bag_crate')
  assert.equal(proParts(['bag_crate', 'bag_lift']).get('bag'), 'bag_lift')
})
