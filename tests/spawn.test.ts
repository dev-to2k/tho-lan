import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Placement } from '../src/world/creatures.ts'
import type { Rock } from '../src/world/rocks.ts'
import { scatterPlacements, scatterSpecies, tightSpots } from '../src/world/spawn.ts'

const flat = (depth: number, taken: Placement[] = [], rocks: Rock[] = [], before: Placement[] = []) => ({
  height: () => -depth, rocks, taken, before, bounds: { halfWidth: 40, length: 64 },
})
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
const ZONES = [
  ['zone_reef', 'top_shell', 10, 5],
  ['zone_reef', 'blue_crab', 5, 5],
  ['zone_reef', 'green_lobster', 3, 5],
  ['zone_wall', 'green_lobster', 4, 10],
  ['zone_wall', 'ornate_lobster', 7, 19],
  ['zone_fjord', 'king_crab', 1, 17],
] as const

test('mỗi loài đủ số con, không con nào trùng chỗ', () => {
  for (const [zone, species, count, depth] of ZONES) {
    const places = scatterSpecies(zone, species, count, flat(depth))
    assert.equal(places.length, count, `${zone} ${species}`)
    places.forEach((a, i) => places.slice(i + 1).forEach((b) => assert.ok(gap(a, b) > 1, `${species} đứng chồng nhau`)))
  }
})

test('hai lượt lặn liền nhau không rải giống nhau', () => {
  const key = () => JSON.stringify(scatterSpecies('zone_reef', 'top_shell', 10, flat(5)))
  assert.notEqual(key(), key())
})

test('lượt nào cũng có ốc và ghẹ gần chỗ xuống nước', () => {
  for (let i = 0; i < 50; i++) {
    const near = (species: 'top_shell' | 'blue_crab', count: number, withinM: number) =>
      scatterSpecies('zone_reef', species, count, flat(5)).filter(({ x, z }) => Math.hypot(x, z) < withinM).length
    assert.ok(near('top_shell', 10, 10) >= 5)
    assert.ok(near('blue_crab', 5, 11) >= 2)
  }
})

test('con mới tránh chỗ đã có con khác, hết chỗ thưa vẫn đủ con', () => {
  const rule = { count: 2, near: { count: 0, withinM: 0 }, reachM: 50, clearM: 0.5, gapM: 3, depthM: [0, 9] as [number, number] }
  const spots = [[10, 0, 1.8, 9], [11, 0, 1.8, 9], [20, 0, 1.8, 9], [30, 0, 0.2, 9]]
  const taken = [{ x: 10, z: 0, yaw: 0 }]
  const places = scatterPlacements(spots, rule, flat(5, taken))
  assert.equal(places[0].x, 20)
  assert.equal(places.length, 2)
  assert.ok(places.every(({ x }) => x !== 30), 'chỗ quá chật không dùng')
})

test('không rải vào chỗ khối đá đẩy thợ lặn ra', () => {
  const rock = { center: { x: 0, y: -4, z: 20 }, radius: 6 }
  for (let i = 0; i < 30; i++) {
    const places = scatterSpecies('zone_reef', 'blue_crab', 5, flat(5, [], [rock]))
    assert.ok(places.every(({ x, z }) => Math.hypot(x, z - 20) > 6))
  }
})

test('không rải sát rìa, nơi nước đẩy người về giữa', () => {
  for (let i = 0; i < 100; i++) {
    const places = scatterSpecies('zone_wall', 'ornate_lobster', 7, flat(19))
    assert.ok(places.every(({ x }) => Math.abs(x) < 33.5))
  }
})

test('lượt sau không con nào nằm lại chỗ lượt trước', () => {
  let before: Placement[] = []
  for (let i = 0; i < 50; i++) {
    const places = scatterSpecies('zone_wall', 'ornate_lobster', 7, flat(19, [], [], before))
    assert.ok(places.every((place) => before.every((old) => gap(old, place) >= 2)))
    before = places
  }
})

test('ghẹ không nằm trùng chỗ ốc hay tôm dù quanh thuyền đã chật', () => {
  for (let i = 0; i < 200; i++) {
    const shells = scatterSpecies('zone_reef', 'top_shell', 10, flat(5))
    const crabs = scatterSpecies('zone_reef', 'blue_crab', 5, flat(5, shells))
    assert.equal(crabs.length, 5)
    assert.ok(crabs.every((crab) => shells.every((shell) => gap(crab, shell) >= 0.8)))
  }
})

test('không rải lên sườn dốc, nơi người lặn bị nâng lên quá tầm với', () => {
  const slope = (x: number) => -17 + Math.max(0, x) * 0.5
  const places = scatterSpecies('zone_fjord', 'king_crab', 5, { ...flat(17), height: slope })
  assert.equal(places.length, 5)
  assert.ok(places.every(({ x }) => x <= 0))
})

test('khe cho con vật ngắm không bao giờ trùng chỗ con bắt được', () => {
  for (const [zone, species, count, depth] of ZONES) {
    const tight = tightSpots(zone)
    const places = scatterSpecies(zone, species, count, flat(depth))
    assert.ok(places.every((place) => tight.every(([x, z]) => gap(place, { x, z }) > 1)))
  }
})
