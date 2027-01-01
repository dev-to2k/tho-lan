// Luật con mồi, số lấy từ poc.json qua balance.ts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PLAYER, SPECIES } from '../src/game/balance.ts'
import { createPrey, distanceTo, grabPrey, pokePrey, updatePrey, type Hunter, type Point, type Prey } from '../src/world/prey.ts'

const DT = 1 / 30
const HOME = { x: 2, y: -4, z: 8 }
const LOBSTER = SPECIES.green_lobster
const CRAB = SPECIES.king_crab
const STILL = { position: { x: 2, y: -3, z: 9 }, speed: 0, lampOnPrey: false }

// yaw 0 là quay mặt về phía +z
const lobster = () => createPrey(LOBSTER, { ...HOME }, 0)
const crab = () => createPrey(CRAB, { ...HOME }, 0)
const from = (prey: Prey, ahead: number, above: number): Point => ({
  x: prey.position.x, y: prey.position.y + above, z: prey.position.z + ahead,
})

function wait(prey: Prey, seconds: number, hunter: Hunter = STILL) {
  for (let left = Math.round(seconds / DT); left > 0; left--) updatePrey(prey, hunter, DT)
}

/** Bơi thẳng tới trước mặt con vật, trả về true nếu nó bỏ chạy giữa đường. */
function swimToward(prey: Prey, speed: number, start: number, stop: number) {
  for (let ahead = start; ahead > stop; ahead -= speed * DT) {
    if (updatePrey(prey, { position: from(prey, ahead, 0), speed, lampOnPrey: false }, DT)) return true
  }
  return false
}

function lure(prey: Prey) {
  for (let i = 0; i < LOBSTER.lurePokes; i++) pokePrey(prey)
  wait(prey, LOBSTER.luredCrawlSec)
}

test('bơi nhẹ từ 4 m tới tầm với thì tôm không chạy', () => {
  const prey = lobster()
  assert.equal(PLAYER.sneakSpeed, 0.6)
  assert.equal(swimToward(prey, PLAYER.sneakSpeed, 4, 1), false)
  assert.equal(prey.state, 'idle')
})

test('bơi nhanh tới gần thì tôm chạy', () => {
  const prey = lobster()
  assert.equal(swimToward(prey, PLAYER.swimSpeed * PLAYER.sprintMult, 4, 1), true)
  assert.equal(prey.state, 'flee')
})

test('bơi nhanh ngoài 4 m thì tôm không hay biết', () => {
  const prey = lobster()
  wait(prey, 10, { position: from(prey, 4.1, 0), speed: 2.24, lampOnPrey: false })
  assert.equal(prey.alert, 0)
})

test('đứng yên thì tôm bình tĩnh lại 0,2 mỗi giây', () => {
  const prey = lobster()
  prey.alert = 0.8
  wait(prey, 2)
  assert.ok(Math.abs(prey.alert - 0.4) < 0.01, `còn ${prey.alert}`)
})

test('chọc 1 lần chưa ra, 2 lần thì bò ra 0,8 m', () => {
  const prey = lobster()
  pokePrey(prey)
  wait(prey, 1)
  assert.equal(prey.state, 'idle')
  assert.deepEqual(prey.position, HOME)
  pokePrey(prey)
  wait(prey, 1)
  assert.equal(prey.state, 'lured')
  assert.ok(Math.abs(distanceTo(prey, HOME) - 0.8) < 0.03, `cách hang ${distanceTo(prey, HOME)}`)
})

test('tôm đứng ngoài 4 giây rồi về hang, phải chọc lại từ đầu', () => {
  const prey = lobster()
  lure(prey)
  wait(prey, 3.8)
  assert.equal(prey.state, 'lured', 'chưa hết 4 giây')
  wait(prey, 0.4)
  assert.equal(prey.state, 'retreat', 'quá 4 giây')
  assert.equal(grabPrey(prey, from(prey, 0, 1)), 'unavailable', 'đang rút về thì không bắt được')
  wait(prey, 1.1)
  assert.equal(prey.state, 'idle')
  assert.ok(distanceTo(prey, HOME) < 0.05, 'về đúng hang')
  pokePrey(prey)
  assert.equal(prey.state, 'idle', 'một lần chọc chưa đủ')
  pokePrey(prey)
  assert.equal(prey.state, 'lured')
})

test('bắt tôm còn trong hang thì gãy râu, kể cả đã chọc một lần', () => {
  const prey = lobster()
  assert.equal(grabPrey(prey, from(prey, 0.5, 0.8)), 'damaged')
  pokePrey(prey)
  assert.equal(grabPrey(prey, from(prey, 0.5, 0.8)), 'damaged')
})

test('tôm đã ra: chộp từ trên 0,3 m thì được, thấp hơn thì hụt', () => {
  const prey = lobster()
  lure(prey)
  assert.equal(grabPrey(prey, from(prey, 0.5, 0.29)), 'too_low')
  assert.equal(grabPrey(prey, from(prey, 0.5, 0.31)), 'ok')
  assert.equal(grabPrey(prey, from(prey, -0.5, 0.31)), 'ok', 'từ phía sau cũng được')
})

test('tôm chạy rồi trốn 12 giây, hiện lại đúng chỗ cũ', () => {
  const prey = lobster()
  swimToward(prey, 2.24, 4, 1)
  // lớp hình dời con vật khi chạy
  prey.position.z -= 1.5
  wait(prey, LOBSTER.fleeDurationSec + 0.1)
  assert.equal(prey.state, 'hidden')
  assert.equal(grabPrey(prey, from(prey, 0, 1)), 'unavailable')
  wait(prey, 11.8)
  assert.equal(prey.state, 'hidden', 'chưa đủ 12 giây')
  wait(prey, 0.4)
  assert.equal(prey.state, 'idle')
  assert.deepEqual(prey.position, HOME)
  assert.equal(prey.alert, 0)
})

test('cua kẹp khi bắt từ trước hoặc ngang, bắt được từ sau lưng', () => {
  const prey = crab()
  const at = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180
    return grabPrey(prey, { x: HOME.x + Math.sin(angle), y: HOME.y + 0.4, z: HOME.z + Math.cos(angle) })
  }
  assert.equal(CRAB.backAngleDeg, 110)
  for (const degrees of [0, 90, -90, 109, -109]) assert.equal(at(degrees), 'pinched', `lệch ${degrees} độ`)
  for (const degrees of [111, -111, 180]) assert.equal(at(degrees), 'ok', `lệch ${degrees} độ`)
})

test('đèn bật mà rình cua từ sau lưng thì an toàn, rọi vào mặt thì cua dè chừng hơn', () => {
  const sneakWithLamp = (side: 1 | -1, speed: number) => {
    const prey = crab()
    for (let away = 4; away > 1; away -= speed * DT) {
      updatePrey(prey, { position: from(prey, away * side, 0), speed, lampOnPrey: true }, DT)
    }
    return prey.alert
  }
  assert.ok(sneakWithLamp(-1, PLAYER.sneakSpeed) < 0.5)
  assert.ok(sneakWithLamp(-1, 0.2) < 0.5, 'bơi thật chậm cũng không bị phạt')
  assert.ok(sneakWithLamp(1, PLAYER.sneakSpeed) > sneakWithLamp(-1, PLAYER.sneakSpeed))
})

test('chọc que không tác dụng lên ốc và cua', () => {
  for (const params of [SPECIES.top_shell, CRAB]) {
    const prey = createPrey(params, { ...HOME }, 0)
    for (let i = 0; i < 5; i++) pokePrey(prey)
    wait(prey, 2)
    assert.equal(prey.state, 'idle', params.name)
    assert.equal(prey.pokes, 0)
    assert.deepEqual(prey.position, HOME)
  }
})

test('ốc nhặt từ phía nào cũng được và không bao giờ chạy', () => {
  const prey = createPrey(SPECIES.top_shell, { ...HOME }, 0)
  assert.equal(swimToward(prey, 3, 4, 0), false)
  assert.equal(grabPrey(prey, from(prey, 0.8, 0)), 'ok')
  assert.equal(grabPrey(prey, from(prey, -0.8, 0)), 'ok')
})
