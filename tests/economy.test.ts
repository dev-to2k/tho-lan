import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  addCatch, buyUpgrade, continueGame, finishDive, formatMoney, handleBlackout, newDay, newGame, pause, readSave, save, saleAmount,
  sellAll, startBay, startDive, swimSpeed,
} from '../src/game/actions.ts'
import { bagWeight, priceOf, rollWeight, SPECIES } from '../src/game/balance.ts'
import { session } from '../src/game/save.ts'
import { getState, setState } from '../src/game/store.ts'

const memory = new Map<string, string>()
let storageBlocked = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get() {
    if (storageBlocked) throw new Error('SecurityError')
    return { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) }
  },
})

beforeEach(() => {
  memory.clear()
  storageBlocked = false
  newGame()
})

test('bán đúng từng đồng, bấm hai lần không cộng hai lần', () => {
  addCatch('green_lobster', 0.5)
  addCatch('green_lobster', 0.5, true)
  finishDive()
  assert.equal(sellAll(), 750_000)
  assert.equal(sellAll(), 0)
  assert.equal(getState().money, 750_000)
})

test('túi chật: đổi con rẻ lấy con đắt, từ chối con không đáng', () => {
  setState({ money: 150_000 })
  assert.ok(buyUpgrade('bag_net'))
  for (let i = 0; i < 8; i++) assert.ok(addCatch('top_shell', 0.5))
  assert.ok(addCatch('green_lobster', 0.9))
  assert.ok(bagWeight(getState().bag) <= getState().bagCapacityKg)
  setState({ bag: Array.from({ length: 4 }, (_, id) => ({ id, species: 'green_lobster' as const, weightKg: 1, damaged: false })) })
  assert.equal(addCatch('top_shell', 0.3), false)
})

test('thiếu đúng một đồng thì không mua được', () => {
  setState({ money: 799_999 })
  assert.equal(buyUpgrade('fins_basic'), false)
  setState({ money: 800_000 })
  assert.equal(buyUpgrade('fins_basic'), true)
  assert.equal(buyUpgrade('fins_basic'), false)
  assert.equal(getState().money, 0)
  assert.equal(swimSpeed(), 1.9)
})

test('ngất: giữ đủ con, nửa tiền, phí cứu không làm âm tiền', () => {
  setState({ money: 50_000, upgrades: ['mask_old'] })
  startDive()
  addCatch('green_lobster', 0.8)
  handleBlackout()
  assert.equal(getState().money, 0)
  finishDive()
  assert.equal(saleAmount(), 400_000)
  sellAll()
  assert.equal(getState().saleMult, 1)
})

test('nửa giá chỉ áp cho hàng của lượt ngất', () => {
  startDive()
  handleBlackout()
  finishDive()
  newDay()
  addCatch('green_lobster', 0.8)
  assert.equal(saleAmount(), 800_000)
  startDive()
  handleBlackout()
  finishDive()
  newDay()
  assert.equal(getState().money, 400_000)
  addCatch('green_lobster', 0.8)
  assert.equal(saleAmount(), 800_000)
})

test('một lượt lặn là một ngày, kể cả khi engine tự đổi phase', () => {
  newDay()
  assert.equal(getState().day, 1)
  setState({ phase: 'diving' })
  finishDive()
  newDay()
  assert.equal(getState().day, 2)
})

test('đang lặn mà tắt trang: mở lại đúng túi, đúng hơi, đúng chỗ, không trừ tiền', () => {
  setState({ money: 500_000, upgrades: ['mask_old'] })
  startDive()
  session.readPose = () => [1, -4, 6, 2, 0]
  setState({ oxygen: 12, shiftLeft: 40 })
  addCatch('green_lobster', 0.8)
  session.readPose = () => null
  assert.equal(readSave()?.diving, true)
  continueGame()
  assert.equal(getState().money, 500_000)
  assert.equal(getState().bag.length, 1)
  assert.equal(getState().day, 1)
  assert.deepEqual(session.resume, { oxygen: 12, shiftLeft: 40, pose: [1, -4, 6, 2, 0] })
  // cảnh chưa dựng xong đã lưu tiếp thì không mất chỗ cũ
  pause()
  assert.deepEqual(JSON.parse(memory.get('tho-lan.save')!).dive, session.resume)
})

test('bản lưu cũ đang lặn dở mà không ghi chỗ đứng thì lặn lại từ thuyền, giữ túi', () => {
  startDive()
  addCatch('green_lobster', 0.8)
  const { dive: _, ...old } = JSON.parse(memory.get('tho-lan.save')!)
  memory.set('tho-lan.save', JSON.stringify(old))
  continueGame()
  assert.equal(session.resume, null)
  assert.equal(getState().bag.length, 1)
})

test('bản lưu mới nhất hỏng thì lấy bản trước', () => {
  setState({ money: 70_000 })
  save()
  setState({ money: 90_000 })
  save()
  memory.set('tho-lan.save', '{hong')
  assert.equal(readSave()?.money, 70_000)
  save()
  memory.set('tho-lan.save', '{"version":1,"bag":[],"dive":{"pose":[1]}}')
  assert.equal(readSave()?.money, 70_000)
})

test('save hỏng, sai phiên bản hay bị chặn đều vào được ván mới', () => {
  for (const bad of ['{hong', '{"version":99}', '{"version":1}', '{"version":1,"money":null,"bag":[]}']) {
    memory.delete('tho-lan.save.prev')
    memory.set('tho-lan.save', bad)
    assert.equal(readSave(), null)
    continueGame()
    assert.equal(getState().phase, 'surface')
  }
  storageBlocked = true
  newGame()
  continueGame()
  assert.equal(getState().money, 0)
})

test('Vịnh Sương không đụng tới ván chính, cua to nhất vẫn vừa túi', () => {
  setState({ money: 900_000 })
  finishDive()
  startBay()
  assert.ok(addCatch('king_crab', SPECIES.king_crab.kgMax))
  handleBlackout()
  finishDive()
  assert.equal(getState().phase, 'title')
  assert.equal(getState().money, 900_000)
  assert.equal(getState().zone, 'zone_reef')
})

test('mua được chân vịt sau chuyến đầu với sản lượng khiêm tốn', () => {
  let total = 0
  for (let i = 0; i < 1000; i++) {
    const shells = [1, 2, 3, 4].map(() => priceOf({ id: 0, species: 'top_shell', weightKg: rollWeight('top_shell'), damaged: false }))
    const lobster = priceOf({ id: 0, species: 'green_lobster', weightKg: rollWeight('green_lobster'), damaged: false })
    total += shells.reduce((a, b) => a + b, 0) + lobster
  }
  const average = total / 1000
  assert.ok(average > 800_000, `trung bình ${average}`)
})

test('tiền hiển thị kiểu Việt Nam', () => {
  assert.equal(formatMoney(0), '0đ')
  assert.equal(formatMoney(1_240_000), '1.240.000đ')
  assert.equal(formatMoney(12_000_000_000), '12.000.000.000đ')
})

test('demo bắt đầu từ số không, hai ngày đầu lặn ca ngắn; bản lưu còn nợ giữ đồ và nợ cũ', () => {
  const { money, debt, bagCapacityKg, shiftLeft, upgrades } = getState()
  assert.deepEqual([money, debt, bagCapacityKg, shiftLeft, upgrades.length], [0, 0, 1.2, 90, 0])
  setState({ day: 3 })
  newDay()
  assert.equal(getState().shiftLeft, 300)

  startDive()
  finishDive()
  const old = JSON.parse(memory.get('tho-lan.save')!)
  memory.set('tho-lan.save', JSON.stringify({ ...old, debt: 20_000_000, upgrades: ['fins_basic'] }))
  continueGame()
  assert.deepEqual([getState().debt, getState().bagCapacityKg], [20_000_000, 4])
  assert.deepEqual([...getState().upgrades].sort(), ['bag_net', 'fins_basic', 'mask_old', 'tool_lure'])
})
