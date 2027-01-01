import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { cameraReach, findRoom, leanAboveGround, verticalShift, type Surroundings } from '../src/engine/cameraRig.ts'

const open: Surroundings = { obstacles: [], ground: () => -20, waterTop: 0 }
const eye = new Vector3(0, -5, 0)
const back = new Vector3(0, 0, 3)

test('nước trống thì lùi hết cỡ', () => {
  assert.equal(cameraReach(eye, back, open), 1)
})

test('đá phía sau chặn camera, đá phía trước thì không', () => {
  const behind = cameraReach(eye, back, { ...open, obstacles: [{ center: new Vector3(0, -5, 3), radius: 1 }] })
  assert.ok(Math.abs(behind * 3 - 1.5) < 1e-6)
  assert.equal(cameraReach(eye, back, { ...open, obstacles: [{ center: new Vector3(0, -5, -1.2), radius: 1 }] }), 1)
})

test('bơi sát mặt đá thì camera vẫn lùi được dọc theo đá', () => {
  assert.equal(cameraReach(eye, back, { ...open, obstacles: [{ center: new Vector3(1.3, -5, 0.2), radius: 1 }] }), 1)
})

test('ép sát đá ở phía sau thì camera về mắt', () => {
  assert.ok(cameraReach(eye, back, { ...open, obstacles: [{ center: new Vector3(0, -5, 1.1), radius: 1 }] }) < 0.05)
})

test('gò cát nằm giữa đường thì dừng trước gò', () => {
  const ridge = (_x: number, z: number) => (z > 1 && z < 2 ? -4.5 : -20)
  assert.ok(cameraReach(eye, back, { ...open, ground: ridge }) * 3 <= 1)
})

test('camera được nâng lên khỏi đáy', () => {
  const offset = new Vector3(0, -3, 1)
  const shift = verticalShift(eye, offset, { ...open, ground: () => -6 })
  assert.ok(Math.abs(eye.y + offset.y + shift - -5.6) < 1e-9)
})

test('đang lặn thì camera không ngoi lên khỏi mặt nước, đang nổi thì được', () => {
  const offset = new Vector3(0, 2, 2)
  const shallow = new Vector3(0, -1, 0)
  assert.ok(Math.abs(shallow.y + offset.y + verticalShift(shallow, offset, open) - -0.3) < 1e-9)
  assert.equal(verticalShift(new Vector3(0, 0.1, 0), offset, open), 0)
})

test('có đá thấp sau lưng thì nhấc camera lên qua nó', () => {
  const rock = { center: new Vector3(0, -5.6, 2.6), radius: 0.6 }
  const room = findRoom(eye, back, { ...open, obstacles: [rock] })
  assert.ok(room.shift > 0)
  assert.ok(room.reach > 0.75)
})

test('sát đáy thì nằm ngang, đủ sâu thì đứng được', () => {
  assert.ok(leanAboveGround(0.45, 1.75) > 1.3)
  assert.equal(leanAboveGround(3, 1.75), 0)
})
