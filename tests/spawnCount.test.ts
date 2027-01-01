import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { setCareer } from '../src/game/career/career.ts'
import { CONTRACTS, initialCareer } from '../src/game/career/rules.ts'
import type { CareerSpecies, CareerZone } from '../src/game/career/types.ts'
import day from '../src/game/data/day.json' with { type: 'json' }
import { startMorning } from '../src/game/day.ts'
import { guaranteedKg, spawnCount } from '../src/game/spawnCount.ts'

beforeEach(() => setCareer({ active: true }))
afterEach(() => setCareer(initialCareer()))

test('số con mỗi lượt theo species.json', () => {
  assert.equal(spawnCount('zone_reef', 'top_shell'), 10)
  assert.equal(spawnCount('zone_reef', 'blue_crab'), 5)
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 3)
  assert.equal(spawnCount('zone_wall', 'green_lobster'), 6)
  assert.equal(spawnCount('zone_wall', 'ornate_lobster'), 11)
  assert.equal(spawnCount('zone_fjord', 'king_crab'), 5)
  assert.equal(spawnCount('zone_reef', 'king_crab'), 0)
})

test('mọi mức đơn và hợp đồng đều có đủ con', () => {
  for (const [zone, bySpecies] of Object.entries(day.orders.countByLevel)) {
    for (const [species, counts] of Object.entries(bySpecies)) {
      const spawned = spawnCount(zone as CareerZone, species as CareerSpecies)
      assert.ok(spawned >= Math.max(...counts), `${zone} ${species}: ${spawned} con, đơn đòi ${counts}`)
    }
  }
  for (const { zone, species, count } of CONTRACTS) assert.ok(spawnCount(zone, species) >= count)
})

test('có đơn thì luôn dư một con, chỉ ở đúng vùng và loài', () => {
  const orderLobsters = (count: number) => setCareer({ order: { zone: 'zone_reef', main: { species: 'green_lobster', count, cash: 0 }, bonus: null } })
  orderLobsters(2)
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 3)
  orderLobsters(3)
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 4)
  orderLobsters(4)
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 5)
  assert.equal(spawnCount('zone_reef', 'blue_crab'), 5)
  assert.equal(spawnCount('zone_wall', 'green_lobster'), 6)
})

test('demo giữ số con của poc.json ở Bãi Rạn', () => {
  setCareer({ active: false })
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 5)
  assert.equal(spawnCount('zone_reef', 'top_shell'), 10)
  assert.equal(spawnCount('zone_reef', 'blue_crab'), 5)
  assert.equal(spawnCount('zone_fjord', 'king_crab'), 5)
})

test('hợp đồng chặng 7 đang mở thì có sẵn một cua từ 5 kg', () => {
  assert.equal(guaranteedKg('zone_fjord', 'king_crab'), 0)
  setCareer({ chapter: 'ch6' })
  assert.equal(guaranteedKg('zone_fjord', 'king_crab'), 5)
  assert.equal(guaranteedKg('zone_wall', 'ornate_lobster'), 0)
  setCareer({ contractsDone: ['ch7'] })
  assert.equal(guaranteedKg('zone_fjord', 'king_crab'), 0)
})

test('việc bắt con tôm đầu tiên có 5 tôm xanh ở rạn, việc khác thì 3', () => {
  startMorning()
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 3)
  setCareer({ gear: [...initialCareer().gear, 'mask_old', 'bag_net', 'tool_lure'] })
  startMorning()
  assert.equal(spawnCount('zone_reef', 'green_lobster'), 5)
  assert.equal(spawnCount('zone_reef', 'top_shell'), 10)
  assert.equal(spawnCount('zone_wall', 'green_lobster'), 6)
})
