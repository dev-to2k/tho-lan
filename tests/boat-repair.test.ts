import assert from 'node:assert/strict'
import { test } from 'node:test'

// Chế độ ngày chơi đọc địa chỉ trang đúng một lần lúc nạp file, nên phải đặt trước rồi mới nạp.
const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) },
})
Object.defineProperty(globalThis, 'location', { configurable: true, value: { hash: '#ngay', search: '' } })

const { getCareer, setCareer } = await import('../src/game/career/career.ts')
const { boatStage, hasFatherBoat, nextBoatPart, nextStep, replan, takeJob, travelSpots } = await import('../src/game/day.ts')
const { payForBoat } = await import('../src/game/dayActions.ts')
const { getState, setState } = await import('../src/game/store.ts')

test('thuyền của cha góp đủ ba lần, đúng thứ tự, mới xuống nước', () => {
  setState({ money: 18_000_000, day: 6 })
  assert.equal(boatStage(), 0)
  assert.equal(payForBoat('boat_fix_1'), false, 'chưa có thuyền thúng thì chưa góp được')
  setCareer({ gear: [...getCareer().gear, 'boat_basket'] })
  assert.equal(payForBoat('boat_wood'), false, 'không nhảy cóc')
  assert.ok(travelSpots().includes('father_boat'))
  assert.equal(hasFatherBoat(), false)
  for (const [index, id] of (['boat_fix_1', 'boat_fix_2', 'boat_wood'] as const).entries()) {
    assert.equal(nextBoatPart()?.id, id)
    assert.equal(payForBoat(id), true)
    assert.equal(boatStage(), index + 1)
  }
  assert.equal(nextBoatPart(), undefined)
  assert.equal(getState().money, 0)
  assert.ok(!travelSpots().includes('father_boat'))
  setCareer({ gear: [...getCareer().gear, 'mask_old', 'bag_net', 'tool_lure'] })
  replan()
  takeJob()
  assert.deepEqual(nextStep(), { text: 'Ra cầu, lên thuyền của cha', spot: 'boat' })
})
