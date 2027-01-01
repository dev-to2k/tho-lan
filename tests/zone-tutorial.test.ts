import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { backToTitle, newGame, startBay } from '../src/game/actions.ts'
import { startCareer } from '../src/game/career/career.ts'
import { emit, getState, setState } from '../src/game/store.ts'
import type { ZoneId } from '../src/game/types.ts'
import { isTrialBay } from '../src/game/save.ts'
import { getProgress, resetProgress } from '../src/story/progress.ts'
import { startTutorial } from '../src/story/tutorial.ts'
import type { StoryGame } from '../src/story/types.ts'
import { getView, setView } from '../src/story/view.ts'

let clock = 0
mock.method(performance, 'now', () => clock)

const body = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }
const prey = (species: string, z: number, state = 'idle') =>
  ({ species, visible: true, prey: { position: { x: 0, y: -18, z }, state, pokes: 0 } })
const game = {
  player: {
    get position() {
      return { ...body }
    },
    yaw: 0,
    pitch: 0,
    speed: 0,
    get atSurface() {
      return body.y > -0.12
    },
  },
  world: { creatures: [] as unknown[] },
} as unknown as StoryGame & { world: { creatures: unknown[] } }

startTutorial(game)

/** Một nhịp của engine, 0,1 giây */
function tick(move: Partial<typeof body> = {}, more: Partial<ReturnType<typeof getState>> = {}) {
  clock += 100
  Object.assign(body, move)
  setState({ phase: body.y > -0.12 ? 'surface' : 'diving', depth: Math.max(0, -body.y), shiftLeft: getState().shiftLeft - 0.1, ...more })
}

/** Lên bờ xong đi vùng khác, như sail() */
function sailTo(zone: string) {
  setState({ phase: 'market' })
  Object.assign(body, { x: 0, y: 0, z: 0 })
  setState({ zone: zone as ZoneId, phase: 'surface', oxygen: 90, oxygenMax: 90, action: null, prompt: null, bag: [] })
  game.world.creatures = [prey('king_crab', 40), prey('ornate_lobster', 40)]
  tick()
}

const hint = () => getView().hint?.id ?? null
// bỏ bước của Bãi Rạn: lượt đầu cập bến để đi vùng khác
const done = () => getProgress().tutorialDone.filter((id) => /^(wall|fjord)_/.test(id))

beforeEach(() => {
  setView({ scene: null, subtitles: [] })
  backToTitle()
  resetProgress()
  newGame()
  startCareer()
})

test('vịnh lạnh: xuống, tìm cua, vòng ra sau, bắt được thì thôi', () => {
  sailTo('zone_fjord')
  assert.equal(hint(), 'fjord_descend')
  assert.deepEqual(getView().subtitles.map(({ speaker }) => speaker), ['npc_erik'])
  tick({ y: -15 })
  assert.equal(hint(), 'fjord_find_crab')
  tick({ y: -18, z: 31 })
  assert.equal(hint(), 'fjord_circle')
  tick({ z: 39 }, { action: 'grab' })
  assert.equal(hint(), null, 'nhường chỗ cho "Giữ E: ôm mai cua"')
  tick({}, { action: null, bag: [{ id: 1, species: 'king_crab', weightKg: 3, damaged: false }] })
  assert.equal(hint(), null)
  assert.deepEqual(done(), ['fjord_descend', 'fjord_find_crab', 'fjord_circle'])
})

test('bị cua kẹp cũng tính là đã hiểu', () => {
  sailTo('zone_fjord')
  tick({ y: -18, z: 31 })
  assert.equal(hint(), 'fjord_circle')
  emit({ type: 'hurt' })
  tick()
  assert.ok(done().includes('fjord_circle'))
})

test('còn một phần ba hơi thì quay lên trước mọi việc khác, lên cạn mới thôi', () => {
  sailTo('zone_fjord')
  tick({ y: -18, z: 31 }, { oxygen: 31 })
  assert.equal(hint(), 'fjord_circle')
  tick({}, { oxygen: 30 })
  assert.equal(hint(), 'fjord_turn_back')
  tick({ y: -7 })
  assert.equal(hint(), 'fjord_turn_back')
  tick({ y: -5.5 })
  assert.ok(done().includes('fjord_turn_back'))
})

test('hết lượt thì bước đã nhắc không hiện lại, bước chưa gặp để lần sau', () => {
  sailTo('zone_fjord')
  sailTo('zone_fjord')
  assert.deepEqual(done(), ['fjord_descend'])
  assert.equal(hint(), 'fjord_find_crab')
  tick({ y: -18, z: 31 })
  assert.equal(hint(), 'fjord_circle')
})

test('vách: xuống, tìm tôm bông, bơi nhẹ, tới nơi mà tôm chưa chạy', () => {
  sailTo('zone_wall')
  assert.equal(hint(), 'wall_descend')
  assert.equal(getView().subtitles[0].speaker, 'npc_tu')
  tick({ y: -12 })
  assert.equal(hint(), 'wall_find_ornate')
  tick({ y: -18, z: 34 })
  assert.equal(hint(), 'wall_sneak')
  game.world.creatures = [prey('ornate_lobster', 35, 'flee')]
  tick()
  assert.equal(hint(), 'wall_sneak')
  game.world.creatures = [prey('ornate_lobster', 35)]
  tick()
  assert.equal(hint(), null)
})

test('vách: lên qua 8 m thì nhắc dừng, đủ 10 giây ở 4 tới 6 m, tạm dừng không tính', () => {
  sailTo('zone_wall')
  tick({ y: -14 })
  tick({ y: -7 })
  assert.notEqual(hint(), 'wall_stop', 'chưa xuống quá 15 m')
  tick({ y: -16 }, { oxygen: 30 })
  assert.equal(hint(), 'wall_turn_back')
  tick({ y: -7.9 })
  assert.equal(hint(), 'wall_stop')
  tick({ y: -5 })
  for (let i = 0; i < 90; i++) tick()
  setState({ phase: 'paused' })
  clock += 60_000
  tick()
  assert.equal(hint(), 'wall_stop')
  for (let i = 0; i < 12; i++) tick()
  assert.ok(done().includes('wall_stop'))
  assert.notEqual(hint(), 'wall_stop')
})

test('vịnh thử: có chữ nhắc, không có lời Erik, không ghi vào ván, lần sau nhắc lại', () => {
  for (let i = 0; i < 2; i++) {
    backToTitle()
    resetProgress()
    startBay()
    game.world.creatures = [prey('king_crab', 40)]
    assert.ok(isTrialBay())
    tick({ y: -14.5, z: 2 })
    assert.equal(hint(), 'fjord_descend')
    tick({ y: -18, z: 31 })
    assert.equal(hint(), 'fjord_circle')
    assert.deepEqual(getView().subtitles, [])
    assert.deepEqual(done(), [])
  }
})
