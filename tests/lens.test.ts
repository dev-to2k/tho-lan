import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Shake, verticalFov } from '../src/engine/lens.ts'

const turned = (air: number, hit: boolean, time: number) => {
  const shake = new Shake()
  const rotation = { x: 0, y: 0, z: 0 }
  if (hit) shake.hit()
  shake.apply({ rotation } as never, 0.016, time, air)
  return Math.hypot(rotation.x, rotation.y, rotation.z)
}

test('góc ngang 90 độ ở màn 16:9 là khoảng 58,7 độ dọc', () => {
  assert.ok(Math.abs(verticalFov(90, true) - 58.72) < 0.01)
  assert.ok(verticalFov(110, true) > verticalFov(75, true))
})

test('màn dọc giữ góc rộng cố định', () => {
  assert.equal(verticalFov(75, false), 82)
})

test('bị kẹp giật mạnh hơn lúc bơi thường', () => {
  assert.ok(turned(60, true, 1) > turned(60, false, 1) * 3)
})

test('hết hơi thì run thêm', () => {
  assert.notEqual(turned(0, false, 1), turned(60, false, 1))
})
