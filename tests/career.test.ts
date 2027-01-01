import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  addCatch, backToTitle, breathingKit, buyUpgrade, catchPrice, continueGame, finishDive, handleBlackout, loadSettings, newDay, newGame, pause, readSave,
  saleAmount, sellAll, setBareEyeBlur, setCameraShake, setFov, startBay, startDive, swimSpeed, toggleLight,
} from '../src/game/actions.ts'
import { DIVE, FOV } from '../src/game/balance.ts'
import {
  bizOffer, buyBiz, buyGear, buyTreasure, treasureOffer, depart, departOffer, endDay, gearOffer, getCareer, takeOrder, nextRepeatMult, payDebt, PLAYABLE_ZONES, sail, setCareer,
} from '../src/game/career/career.ts'
import {
  bizPrice, bizProfit, brandMult, BUSINESSES, canEnterZone, CHAPTERS, companyValue, CONTRACTS, dailyProfit, diveStats, GEAR,
  initialCareer, meetsContract, netWorth, openContract, quoteBag, reachedChapter, rollMarket, sameZoneDives, TREASURES, tripCost,
} from '../src/game/career/rules.ts'
import { judgeOrder } from '../src/game/career/orders.ts'
import type { CareerCatch, CareerSpecies, CareerZone, ChapterId, GearId, Order } from '../src/game/career/types.ts'
import economy from '../src/game/data/economy.json' with { type: 'json' }
import speciesData from '../src/game/data/species.json' with { type: 'json' }
import { session } from '../src/game/save.ts'
import { getState, setState } from '../src/game/store.ts'
import { describeGear } from '../src/ui/shore/gearText.ts'
import type { CatchItem } from '../src/game/types.ts'

const FULL_KEY = 'tho-lan.full'
const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) },
})

// Engine mới có Bãi Rạn, test mở cả ba vùng để đi trọn 8 chặng.
const builtZones = [...PLAYABLE_ZONES]
PLAYABLE_ZONES.splice(0, PLAYABLE_ZONES.length, 'zone_reef', 'zone_wall', 'zone_fjord')

const allGear = GEAR.map((item) => item.id)
const career = (partial = {}) => ({ ...initialCareer(), ...partial })
const fish = (species: CareerSpecies, weightKg = 1, damaged = false): CareerCatch => ({ id: Math.random(), species, weightKg, damaged })
const many = (count: number, species: CareerSpecies, weightKg = 1, damaged = false) =>
  Array.from({ length: count }, () => fish(species, weightKg, damaged))
const setBag = (bag: CareerCatch[]) => setState({ bag: bag as CatchItem[] })
const saved = () => JSON.parse(memory.get(FULL_KEY)!)

/** Một lượt lặn giả: xuống nước, có sẵn hàng trong túi, lên thuyền. */
function dive(bag: CareerCatch[], isBlackout = false) {
  startDive()
  setBag(bag)
  if (isBlackout) handleBlackout()
  finishDive()
}

beforeEach(() => {
  memory.clear()
  setCareer({ ...initialCareer(), active: true })
  newGame()
})

// --- Luật thuần ---

test('mặc định không bật bản đầy đủ, và Vịnh Sương chưa mở', () => {
  assert.equal(initialCareer().active, false)
  assert.deepEqual(builtZones, ['zone_reef', 'zone_wall'])
})

test('món chưa ra mắt không bán', () => {
  const hidden = economy.gear.filter((item) => !item.launch).map((item) => item.id as GearId)
  for (const id of hidden) {
    assert.ok(!allGear.includes(id))
    assert.equal(gearOffer(id).kind, 'locked')
    assert.equal(buyGear(id), false)
  }
})

test('bắt đầu từ số không: không tiền, không nợ, tay không; đủ kính và túi thì được tặng que', () => {
  assert.deepEqual([getState().money, getState().debt, getState().bagCapacityKg], [0, 0, 1.2])
  assert.deepEqual([breathingKit().hasLure, breathingKit().clearVision, breathingKit().shiftTimeSec], [false, false, 180])
  setState({ money: 1_350_000 })
  assert.equal(buyGear('tool_lure'), false)
  assert.ok(buyGear('mask_old'))
  assert.deepEqual([breathingKit().clearVision, breathingKit().hasLure], [true, false])
  assert.ok(buyGear('bag_net'))
  assert.deepEqual([breathingKit().hasLure, getState().bagCapacityKg, getState().money], [true, 4, 1_000_000])
  assert.ok(buyGear('suit_wet'))
  assert.equal(breathingKit().shiftTimeSec, 300)
  assert.ok(saved().career.gear.includes('tool_lure'))
})

test('giá và lời cơ sở theo cấp, làm tròn 3 chữ số có nghĩa', () => {
  for (const { id, basePrice, growth, incomePerDay, costPerDay } of BUSINESSES) {
    assert.equal(bizPrice(id, 1), Number(basePrice.toPrecision(3)))
    assert.equal(bizPrice(id, 3), Number((basePrice * growth ** 2).toPrecision(3)))
    assert.equal(bizProfit(id, 2), Number(((incomePerDay - costPerDay) * growth).toPrecision(3)))
  }
  const biz = { ...initialCareer().biz, biz_cage: 2 }
  assert.equal(dailyProfit(biz), bizProfit('biz_cage', 1) + bizProfit('biz_cage', 2))
  assert.equal(companyValue(biz), dailyProfit(biz) * economy.business.valuationDays)
})

test('mua hết mọi cấp mọi cơ sở vẫn là số nguyên an toàn', () => {
  const biz = { ...initialCareer().biz }
  for (const { id, maxLevel } of BUSINESSES) biz[id] = maxLevel
  assert.ok(Number.isSafeInteger(netWorth(1e14, 0, career({ biz, gear: allGear }))))
})

test('con thứ 10 giá thường, con thứ 11 bán dồn, tính cả hàng đã bán trong ngày', () => {
  const { lines } = quoteBag(many(11, 'green_lobster'), career())
  assert.equal(lines[9].amount, 1_000_000)
  assert.equal(lines[9].isBulk, false)
  assert.equal(lines[10].amount, 1_000_000 * economy.market.bulkMult)
  assert.equal(lines[10].isBulk, true)
  const later = quoteBag([fish('green_lobster'), fish('green_lobster'), fish('top_shell')], career({ soldToday: { green_lobster: 9 } }))
  assert.deepEqual(later.lines.map((line) => line.isBulk), [false, true, false])
})

test('giá chợ, hàng hư và uy tín cùng nhân vào giá', () => {
  const market = { green_lobster: 1.2 }
  assert.equal(quoteBag([fish('green_lobster', 1, true)], career({ market })).total, 600_000)
  assert.equal(quoteBag([fish('green_lobster')], career({ reputation: 100 })).total, 1_150_000)
  assert.equal(quoteBag([fish('green_lobster')], career({ reputation: 500 })).total, 1_150_000)
  assert.deepEqual(new Set(Object.values(rollMarket(() => 0))), new Set([economy.market.multMin]))
  assert.deepEqual(new Set(Object.values(rollMarket(() => 1))), new Set([economy.market.multMax]))
})

test('thương hiệu: từ đáy chung tới trần riêng của từng vùng', () => {
  const { min, maxByZone, zoneTarget } = economy.brand
  for (const diveZone of ['zone_reef', 'zone_wall', 'zone_fjord'] as const) {
    assert.equal(brandMult(career({ diveZone })), min)
    assert.equal(brandMult(career({ diveZone, diveRevenue: zoneTarget[diveZone] * 9 })), maxByZone[diveZone])
  }
})

test('lặn mãi một vùng thì khách ngán: đếm trong 5 lượt gần nhất, có lưu', () => {
  const reefs = (count: number) => career({ pastZones: Array(count - 1).fill('zone_reef') })
  const mults = [1, 2, 3, 4, 5].map((count) => brandMult(reefs(count)) / economy.brand.min)
  assert.deepEqual(mults.map((mult) => Number(mult.toFixed(4))), [1, 1, 0.8, 0.6, 0.6])
  const go = (zone: CareerZone) => {
    dive([])
    assert.ok(sail(zone))
    return sameZoneDives(getCareer())
  }
  assert.equal(go('zone_reef'), 1, 'mới có một vùng thì chưa phạt')
  setCareer({ gear: allGear })
  setCareer({ pastZones: ['zone_reef', 'zone_reef'] })
  assert.equal(nextRepeatMult('zone_reef'), 1, 'chưa làm ăn thì không báo')
  setCareer({ biz: { ...initialCareer().biz, biz_cage: 1 } })
  assert.equal(nextRepeatMult('zone_reef'), 0.6)
  assert.equal(nextRepeatMult('zone_wall'), 1)
  setCareer({ pastZones: [], biz: initialCareer().biz })
  const counts = (['zone_reef', 'zone_reef', 'zone_wall', 'zone_reef', 'zone_wall', 'zone_wall'] as const).map(go)
  assert.deepEqual(counts, [2, 3, 1, 4, 2, 3])
  assert.deepEqual(saved().career.pastZones, ['zone_reef', 'zone_wall', 'zone_reef', 'zone_wall'])
})

test('chặng: thiếu 1 đồng thì chưa lên, lên nhiều chặng một lúc, không tụt', () => {
  const target = CHAPTERS.find((item) => item.id === 'ch2')!.netWorth!
  const withBoat = career({ gear: [...initialCareer().gear, 'boat_wood'] })
  const gearWorth = netWorth(0, 0, withBoat)
  assert.equal(reachedChapter(target - gearWorth - 1, 0, withBoat), 'ch1')
  assert.equal(reachedChapter(target - gearWorth, 0, withBoat), 'ch2')
  assert.equal(reachedChapter(1e14, 1, withBoat), 'ch0')
  assert.equal(reachedChapter(1e14, 0, career()), 'ch0', 'chưa chuộc được thuyền của cha')
  assert.equal(reachedChapter(1e14, 0, withBoat), 'ch4')
  assert.equal(reachedChapter(0, 20_000_000, career({ chapter: 'ch4' })), 'ch4')
  assert.equal(reachedChapter(1e14, 0, career({ chapter: 'ch4', contractsDone: ['ch5'] })), 'ch5')
})

test('hợp đồng chỉ mở ở chặng liền trước, xong rồi thì thôi', () => {
  assert.equal(openContract(career({ chapter: 'ch3' })), null)
  assert.equal(openContract(career({ chapter: 'ch4' }))?.chapter, 'ch5')
  assert.equal(openContract(career({ chapter: 'ch4', contractsDone: ['ch5'] })), null)
  assert.equal(openContract(career({ chapter: 'ch7' })), null)
})

test('đề bài: thiếu con, hàng hư, nhẹ cân đều trượt', () => {
  const [lobster, , bigCrab] = CONTRACTS
  assert.ok(meetsContract(many(lobster.count, 'ornate_lobster'), lobster))
  assert.ok(!meetsContract(many(lobster.count - 1, 'ornate_lobster'), lobster))
  assert.ok(!meetsContract([...many(lobster.count - 1, 'ornate_lobster'), fish('ornate_lobster', 1, true)], lobster))
  assert.ok(meetsContract([fish('king_crab', bigCrab.minKg)], bigCrab))
  assert.ok(!meetsContract([fish('king_crab', bigCrab.minKg - 0.01)], bigCrab))
})

test('vùng lặn đòi đủ đồ và đúng chặng', () => {
  assert.ok(canEnterZone('zone_reef', career()))
  assert.ok(!canEnterZone('zone_wall', career({ gear: ['tank_small'] })))
  assert.ok(canEnterZone('zone_wall', career({ gear: ['tank_small', 'boat_basket'] })))
  assert.ok(!canEnterZone('zone_fjord', career({ gear: allGear, chapter: 'ch2' })))
  assert.ok(canEnterZone('zone_fjord', career({ gear: allGear, chapter: 'ch3' })))
})

test('số đồ nghề: lấy món tốt nhất, tàu gỗ chỉ tăng hơi của bình, găng giảm nửa cú kẹp', () => {
  const start = initialCareer().gear
  const { sec, ratio } = economy.airPenalty.crab
  assert.deepEqual(diveStats(start), {
    airMaxSec: 45, hasTank: false, bagKg: 1.2, swimSpeed: 1.4, hasLure: false, hasLight: false, clearVision: false, shiftTimeSec: 180, pinchAirLossSec: sec,
  })
  assert.equal(diveStats([...start, 'boat_wood']).airMaxSec, 45)
  assert.equal(diveStats([...start, 'tool_gloves']).pinchAirLossSec, sec / 2)
  const full = diveStats(allGear)
  assert.equal(full.airMaxSec, 660 * 1.15)
  assert.equal(full.pinchAirLossSec, (ratio * full.airMaxSec) / 2)
  assert.ok(full.hasTank && full.hasLight)
})

// --- Thao tác ---

test('ván mới vào thẳng mặt nước ngày 1', () => {
  const { phase, day, money, debt } = getState()
  assert.deepEqual({ phase, day, money, debt }, { phase: 'surface', day: 1, money: 0, debt: economy.start.debt })
  assert.equal(getCareer().active, true)
})

test('mua đồ: thiếu 1 đồng không được, mua xong túi và tốc độ đổi ngay', () => {
  setState({ money: 999_999 })
  assert.deepEqual(gearOffer('bag_crate'), { kind: 'poor', price: 1_000_000, missing: 1 })
  assert.equal(buyGear('bag_crate'), false)
  setState({ money: 1_800_000 })
  assert.ok(buyGear('bag_crate'))
  assert.ok(buyGear('fins_basic'))
  assert.equal(buyGear('fins_basic'), false)
  assert.equal(getState().money, 0)
  assert.equal(getState().bagCapacityKg, 12)
  assert.equal(swimSpeed(), 1.9)
  assert.equal(gearOffer('tank_big').kind, 'locked')
})

test('cơ sở: khóa theo chặng, dừng ở cấp tối đa', () => {
  setState({ money: 1e14, debt: 1 })
  assert.equal(bizOffer('biz_cage').kind, 'locked')
  assert.equal(buyBiz('biz_cage'), false)
  payDebt(1)
  setCareer({ gear: [...initialCareer().gear, 'boat_basket'] })
  assert.equal(buyGear('boat_wood'), false, 'phải sửa đủ ba lần')
  for (const id of ['boat_fix_1', 'boat_fix_2', 'boat_wood'] as const) assert.ok(buyGear(id), id)
  const { maxLevel } = BUSINESSES.find((item) => item.id === 'biz_cage')!
  for (let i = 0; i < maxLevel; i++) assert.ok(buyBiz('biz_cage'))
  assert.equal(bizOffer('biz_cage').kind, 'owned')
  assert.equal(buyBiz('biz_cage'), false)
  assert.equal(getCareer().biz.biz_cage, maxLevel)
})

test('trả nợ: có mức tối thiểu, phần lẻ cuối trả được, trả dư thì kẹp', () => {
  const { minPayment } = economy.debt
  setCareer({ gear: [...initialCareer().gear, 'boat_wood'] })
  setState({ money: 30_000_000, debt: 20_000_000 })
  assert.equal(payDebt(minPayment - 1), 0)
  assert.equal(payDebt(-5), 0)
  assert.equal(payDebt(Number.NaN), 0)
  assert.equal(payDebt(minPayment), minPayment)
  setState({ debt: 400_000 })
  assert.equal(payDebt(399_999), 0)
  assert.equal(getCareer().chapter, 'ch0')
  assert.equal(payDebt(minPayment), 400_000)
  assert.equal(getCareer().chapter, 'ch1')
  assert.equal(payDebt(minPayment), 0)
  setState({ debt: 20_000_000, money: minPayment - 1 })
  assert.equal(payDebt(20_000_000), 0)
})

test('ngất: bán nửa giá, điểm thương hiệu tính theo tiền thực nhận', () => {
  setCareer({ gear: [...initialCareer().gear, 'mask_old'] })
  setState({ money: 1_000_000 })
  dive([fish('green_lobster')], true)
  assert.equal(saleAmount(), 500_000)
  assert.equal(sellAll(), 500_000)
  assert.equal(sellAll(), 0)
  assert.equal(getState().money, 1_500_000 - DIVE.blackoutFee)
  assert.equal(getCareer().diveRevenue, 500_000)
  assert.equal(getCareer().blackedOut, true)
  sail('zone_reef')
  assert.equal(getCareer().blackedOut, false)
  assert.equal(getState().saleMult, 1)
})

test('bán hai lần trong ngày vẫn cộng dồn số con', () => {
  dive(many(6, 'top_shell'))
  sellAll()
  setBag(many(6, 'top_shell'))
  sellAll()
  assert.equal(getCareer().soldToday.top_shell, 12)
  assert.equal(getCareer().diveRevenue, 10 * 250_000 + 2 * 250_000 * economy.market.bulkMult)
})

test('ra khơi: nhận tiền làm ăn theo thương hiệu, sang ngày, chợ đổi giá, bấm hai lần không nhận hai lần', () => {
  const biz = { ...initialCareer().biz, biz_cage: 1 }
  setCareer({ biz })
  dive([])
  assert.ok(sail('zone_reef'))
  const amount = Math.round(dailyProfit(biz) * economy.brand.min)
  assert.equal(getState().money, amount)
  assert.deepEqual(getCareer().lastPayout, { amount, brand: economy.brand.min })
  assert.equal(getState().day, 2)
  assert.equal(getState().phase, 'surface')
  assert.equal(Object.keys(getCareer().market).length, 5)
  assert.deepEqual(getCareer().soldToday, {})
  assert.equal(sail('zone_reef'), false)
  assert.equal(getState().money, amount)
})

test('quên bán mà ra khơi thì hàng được bán luôn và vẫn tính điểm', () => {
  dive(many(3, 'green_lobster'))
  newDay()
  assert.equal(getState().bag.length, 0)
  assert.equal(getState().money, 3_000_000)
  assert.equal(getCareer().lastPayout?.brand, economy.brand.maxByZone.zone_reef)
})

test('chuyến Vịnh Sương: thiếu 1 đồng không đi, không mất hàng; tiền làm ăn hôm nay được tính vào', () => {
  const cost = tripCost('zone_fjord')
  setCareer({ gear: allGear, chapter: 'ch3' })
  setState({ money: cost - 1 })
  dive([])
  assert.equal(sail('zone_fjord'), false)
  assert.equal(getState().day, 1)
  const biz = { ...initialCareer().biz, biz_cage: 1 }
  setCareer({ biz })
  assert.ok(sail('zone_fjord'))
  assert.equal(getState().money, Math.round(dailyProfit(biz) * economy.brand.min) - 1)
  assert.equal(getState().zone, 'zone_fjord')
})

test('hết tiền chuyến thì "Ngày mới" đưa về Bãi Rạn', () => {
  setCareer({ gear: allGear, chapter: 'ch3', diveZone: 'zone_fjord' })
  dive([])
  newDay()
  assert.equal(getCareer().diveZone, 'zone_reef')
})

test('hợp đồng: sai vùng, hàng hư hay ngất đều trượt; đạt sớm vẫn được ghi, đủ tài sản mới lên chặng', () => {
  const samples = many(3, 'ornate_lobster')
  const reset = (diveZone: CareerZone) => {
    setCareer({ chapter: 'ch4', contractsDone: [], diveZone, blackedOut: false })
    setState({ phase: 'surface', debt: 0, money: 0 })
  }
  const attempt = (diveZone: CareerZone, bag: CareerCatch[], isBlackout = false) => {
    reset(diveZone)
    dive(bag, isBlackout)
    return getCareer().contractsDone
  }
  assert.deepEqual(attempt('zone_reef', samples), [])
  assert.deepEqual(attempt('zone_wall', many(3, 'ornate_lobster', 1, true)), [])
  assert.deepEqual(attempt('zone_wall', samples, true), [])
  assert.deepEqual(attempt('zone_wall', samples), ['ch5'])
  assert.equal(getCareer().chapter, 'ch4')
  setState({ money: CHAPTERS.find((item) => item.id === 'ch5')!.netWorth! })
  sellAll()
  assert.equal(getCareer().chapter, 'ch5')
})

// --- Lưu ---

test('lưu rồi mở lại y nguyên, ở bờ thì về bờ', () => {
  setState({ money: 10_000_000 })
  buyGear('bag_crate')
  dive([fish('blue_crab')])
  const before = getCareer()
  const { money } = getState()
  setCareer({ ...initialCareer(), active: true })
  setState({ money: 0, bag: [] })
  continueGame()
  assert.deepEqual(getCareer(), before)
  assert.equal(getState().money, money)
  assert.equal(getState().bag.length, 1)
  assert.equal(getState().phase, 'market')
  assert.equal(getState().bagCapacityKg, 12)
})

test('tắt trang giữa lượt: lặn tiếp đúng chỗ, giữ túi, không trừ tiền, ngày mới cộng đúng một lần', () => {
  setState({ money: 500_000 })
  startDive()
  setBag([fish('green_lobster')])
  session.readPose = () => [3, -5, 8, 1, 0.2]
  setState({ oxygen: 20, shiftLeft: 70 })
  pause()
  session.readPose = () => null
  for (let i = 0; i < 2; i++) {
    continueGame()
    assert.deepEqual(session.resume, { oxygen: 20, shiftLeft: 70, pose: [3, -5, 8, 1, 0.2] })
    assert.equal(getState().money, 500_000)
    assert.equal(getState().bag.length, 1)
    assert.equal(getState().phase, 'surface')
  }
  finishDive()
  newDay()
  assert.equal(getState().day, 2)
  assert.equal(session.resume, null)
  assert.equal(saved().diving, false)
})

test('save hỏng thì bỏ qua và vào ván mới', () => {
  const good = saved()
  const broken = [
    null, {}, { ...good, version: 99 }, { ...good, money: null }, { ...good, day: 1.5 }, { ...good, bag: [{ species: 'ca_voi' }] },
    { ...good, career: null },
    ...[
      { chapter: 'ch9' }, { gear: ['laser'] }, { biz: {} }, { biz: { ...good.career.biz, biz_cage: 99 } },
      { biz: { ...good.career.biz, biz_cage: 0.5 } }, { market: { top_shell: 'x' } }, { soldToday: null }, { diveZone: 'mat_trang' },
      { contractsDone: ['ch1'] }, { lastPayout: 5 }, { diveRevenue: -1 },
    ].map((part) => ({ ...good, career: { ...good.career, ...part } })),
  ].map((value) => JSON.stringify(value))
  for (const text of ['{hong', ...broken]) {
    memory.delete(`${FULL_KEY}.prev`)
    memory.set(FULL_KEY, text)
    assert.equal(readSave(), null, text)
    continueGame()
    assert.equal(getState().phase, 'surface')
    assert.deepEqual(getCareer().gear, initialCareer().gear)
  }
})

test('cảnh thử Vịnh Sương không đụng ván, vịnh thật thì có lưu', () => {
  setState({ money: 9_000_000 })
  dive([])
  const before = memory.get(FULL_KEY)
  startBay()
  addCatch('king_crab', 5)
  handleBlackout()
  assert.equal(getCareer().blackedOut, false)
  finishDive()
  assert.equal(getState().phase, 'title')
  assert.equal(getState().money, 9_000_000)
  assert.equal(memory.get(FULL_KEY), before)

  continueGame()
  setCareer({ gear: allGear, chapter: 'ch3' })
  sail('zone_fjord')
  dive([fish('king_crab', 5)])
  assert.equal(getState().phase, 'market')
  assert.equal(saved().bag.length, 1)
  assert.ok(sellAll() > 0)
})

test('demo không đổi: khóa lưu riêng, không bán dồn, không đụng bản đầy đủ', () => {
  const full = memory.get(FULL_KEY)
  setCareer({ active: false })
  const before = getCareer()
  newGame()
  setBag(many(11, 'green_lobster'))
  startDive()
  finishDive()
  assert.equal(sellAll(), 11_000_000)
  newDay()
  assert.equal(getState().day, 2)
  newDay()
  assert.equal(getState().day, 2)
  assert.equal(getState().oxygenMax, DIVE.airMaxSec)
  assert.equal(getCareer(), before)
  assert.equal(memory.get(FULL_KEY), full)
  assert.ok(memory.has('tho-lan.save'))
})

// --- Đi trọn ---

function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

/** Người chơi giả bắt được 7 phần 10 số con có trong vùng, lấy con đắt trước cho tới khi đầy túi. */
function fakeCatch(zone: CareerZone, random: () => number) {
  const ids: CareerSpecies[] = ['king_crab', 'ornate_lobster', 'green_lobster', 'blue_crab', 'top_shell']
  const contract = openContract(getCareer())
  const bag = contract?.zone === zone ? many(contract.count, contract.species, Math.max(contract.minKg, 1.5)) : []
  let room = getState().bagCapacityKg - bag.reduce((sum, item) => sum + item.weightKg, 0)
  for (const id of ids) {
    const { countPerDive, kgMin, kgMax } = speciesData.species[id]
    const total = Math.round(((countPerDive as Partial<Record<CareerZone, number>>)[zone] ?? 0) * 0.7)
    for (let i = bag.filter((item) => item.species === id).length; i < total; i++) {
      const kg = Math.round((kgMin + (kgMax - kgMin) * random() ** speciesData.rules.kgExponent) * 100) / 100
      if (kg > room) continue
      bag.push(fish(id, kg))
      room -= kg
    }
  }
  return bag
}

/** Đồ rẻ trước, rồi trả nợ, rồi cơ sở hoàn vốn nhanh nhất. */
function spend() {
  const cheapFirst = [...GEAR].sort((a, b) => a.price - b.price)
  const nextGear = (): GearId | undefined => cheapFirst.find((item) => gearOffer(item.id).kind === 'ready')?.id
  for (let id = nextGear(); id; id = nextGear()) buyGear(id)
  payDebt(getState().money)
  const payback = (id: (typeof BUSINESSES)[number]['id']) => {
    const level = getCareer().biz[id] + 1
    return bizPrice(id, level) / bizProfit(id, level)
  }
  const nextBiz = () =>
    BUSINESSES.map((item) => item.id).filter((id) => bizOffer(id).kind === 'ready').sort((a, b) => payback(a) - payback(b))[0]
  for (let id = nextBiz(); id; id = nextBiz()) buyBiz(id)
}

function bestZone(): CareerZone {
  const contract = openContract(getCareer())
  const zones: CareerZone[] = ['zone_fjord', 'zone_wall', 'zone_reef']
  const wanted = contract ? [contract.zone, ...zones] : zones
  return wanted.find((zone) => canEnterZone(zone, getCareer()) && getState().money >= tripCost(zone)) ?? 'zone_reef'
}

test('đi trọn từ tay trắng tới tỷ phú đô trong 200 ngày', () => {
  const realRandom = Math.random
  Math.random = seededRandom(7)
  const reached: Partial<Record<ChapterId, number>> = {}
  const note = () => {
    const rank = CHAPTERS.findIndex((item) => item.id === getCareer().chapter)
    for (const { id } of CHAPTERS.slice(0, rank + 1)) reached[id] ??= getState().day
  }
  while (getCareer().chapter !== 'ch7' && getState().day <= 200) {
    dive(fakeCatch(getCareer().diveZone, Math.random))
    sellAll()
    spend()
    note()
    assert.ok(sail(bestZone()))
    note()
  }
  Math.random = realRandom
  const worth = netWorth(getState().money, getState().debt, getCareer())
  console.log(`Ngày lên chặng: ${JSON.stringify(reached)}, tài sản cuối ${worth.toLocaleString('vi')}đ`)
  assert.equal(getCareer().chapter, 'ch7', 'thang tiền kẹt hoặc quá 200 ngày')
})

test('ván demo mở ở bản đầy đủ không mất tiền, nợ, hàng hay chân vịt', () => {
  setCareer({ active: false })
  newGame()
  setState({ money: 800_000, day: 4, debt: 20_000_000 })
  buyUpgrade('fins_basic')
  setState({ money: 1_234_567 })
  startDive()
  setBag([fish('green_lobster', 0.5)])
  finishDive()
  memory.delete(FULL_KEY)

  setCareer({ active: true })
  continueGame()
  const { phase, money, debt, day, bag } = getState()
  assert.deepEqual([phase, money, debt, day, bag.length], ['market', 1_234_567, 20_000_000, 4, 1])
  assert.equal(swimSpeed(), diveStats(['fins_basic']).swimSpeed)
  for (const id of ['fins_basic', 'mask_old', 'bag_net', 'tool_lure']) assert.ok(saved().career.gear.includes(id), id)
  assert.deepEqual([breathingKit().hasLure, getState().bagCapacityKg], [true, 4])
  assert.equal(JSON.parse(memory.get('tho-lan.save')!).money, 1_234_567)
})

test('giá chợ 30 ngày liền nằm trong khung và có đổi', () => {
  const { multMin, multMax } = economy.market
  const days = Array.from({ length: 30 }, () => {
    dive([])
    assert.ok(sail('zone_reef'))
    return getCareer().market
  })
  for (const mult of days.flatMap((market) => Object.values(market))) assert.ok(mult >= multMin && mult <= multMax)
  assert.ok(new Set(days.map((market) => market.top_shell)).size > 5)
})

test('bình hơi, đèn và găng tay có tác dụng ở bản đầy đủ, demo giữ số cũ', () => {
  assert.deepEqual([breathingKit().airMaxSec, breathingKit().hasTank, breathingKit().hasLight], [45, false, false])
  toggleLight()
  assert.equal(getState().lightOn, false)
  const bare = breathingKit().pinchAirLossSec
  setCareer({ gear: allGear })
  assert.equal(breathingKit().airMaxSec, diveStats(allGear).airMaxSec)
  assert.equal(breathingKit().hasTank, true)
  assert.ok(breathingKit().pinchAirLossSec < diveStats(allGear.filter((id) => id !== 'tool_gloves')).pinchAirLossSec)
  toggleLight()
  assert.equal(getState().lightOn, true)
  setCareer({ active: false })
  assert.deepEqual([breathingKit().airMaxSec, breathingKit().hasTank, breathingKit().pinchAirLossSec, bare], [DIVE.airMaxSec, false, 8, 8])
})

test('bản lưu thiếu món trong bộ đồ ban đầu thì mở được và được bù', () => {
  startDive()
  finishDive()
  const old = saved()
  old.career.gear = ['fins_basic', 'bag_net', 'tool_lure']
  old.debt = 7_000_000
  memory.set(FULL_KEY, JSON.stringify(old))
  continueGame()
  assert.equal(getState().debt, 7_000_000)
  assert.equal(getState().bagCapacityKg, 4)
  assert.deepEqual([...getCareer().gear].sort(), [...initialCareer().gear, 'fins_basic', 'bag_net', 'tool_lure', 'mask_old'].sort())
})

test('không có que thì không dụ được tôm, demo cũng phải có kính và túi mới được tặng', () => {
  assert.equal(breathingKit().hasLure, false)
  setCareer({ gear: [...initialCareer().gear, 'tool_lure'] })
  assert.equal(breathingKit().hasLure, true)
  setCareer({ active: false })
  newGame()
  setState({ money: 350_000 })
  assert.equal(buyUpgrade('tool_lure'), false)
  assert.ok(buyUpgrade('bag_net'))
  assert.deepEqual([breathingKit().hasLure, getState().bagCapacityKg], [false, 4])
  assert.ok(buyUpgrade('mask_old'))
  assert.deepEqual([breathingKit().hasLure, breathingKit().clearVision, getState().money], [true, true, 0])
})

test('góc nhìn và rung hình: kẹp trong khoảng, lưu lại, không mất khi đổi ván, số hỏng thì về mặc định', () => {
  setFov(200)
  assert.equal(getState().fov, FOV.max)
  setFov(80)
  setCameraShake(false)
  setBareEyeBlur(false)
  newGame()
  backToTitle()
  setState({ fov: FOV.normal, cameraShake: true, bareEyeBlur: true })
  loadSettings()
  assert.deepEqual([getState().fov, getState().cameraShake, getState().bareEyeBlur], [80, false, false])
  memory.set('tho-lan.settings', '{"quality":"low","fov":"rộng"}')
  loadSettings()
  assert.deepEqual([getState().fov, getState().cameraShake], [FOV.normal, true])
})

test('ngủ rồi sáng mai mới ra khơi: cùng kết quả với sail, tiền làm ăn chỉ cộng một lần', () => {
  setCareer({ gear: allGear, chapter: 'ch3', biz: { ...initialCareer().biz, biz_cage: 2 } })
  dive([fish('green_lobster')])
  const before = getState().money + saleAmount()
  const payout = endDay()
  assert.deepEqual([getState().phase, getState().day, getState().bag.length], ['market', 2, 0])
  assert.equal(getState().money, before + payout.amount)
  assert.equal(getCareer().diveZone, 'zone_reef')

  setState({ money: tripCost('zone_fjord') - 1 })
  assert.equal(departOffer('zone_fjord').kind, 'poor')
  assert.equal(depart('zone_fjord'), false)
  setState({ money: tripCost('zone_fjord') })
  assert.ok(depart('zone_fjord'))
  assert.deepEqual([getState().phase, getState().day, getState().money], ['surface', 2, 0])
  assert.deepEqual(getCareer().pastZones, ['zone_reef'])
})

const shellOrder: Order = {
  zone: 'zone_reef', main: { species: 'top_shell', count: 2, cash: 50_000 },
  bonus: { kind: 'count', species: 'top_shell', count: 3, cash: 30_000 }, shiftTimeSec: 90, marketMult: 1,
}

test('đơn ngày đầu: hai ổ ốc 0,3 kg cộng thưởng vừa đủ mua kính, ca lặn 90 giây', () => {
  takeOrder(shellOrder)
  assert.equal(breathingKit().shiftTimeSec, 90)
  dive(many(2, 'top_shell', 0.3))
  assert.deepEqual(getCareer().orderResult, { main: true, bonus: false })
  assert.equal(sellAll(), 150_000)
  assert.equal(getState().money, 200_000)
  assert.equal(getCareer().diveRevenue, 150_000)
  assert.ok(buyGear('mask_old'))
  assert.equal(breathingKit().shiftTimeSec, 90)
  endDay()
  assert.deepEqual([getState().money, getCareer().order, breathingKit().shiftTimeSec], [0, null, 180])
})

test('đơn: xong thì lên mức và cộng hệ số thương hiệu, trượt thì xuống mức, thưởng trả một lần', () => {
  const base = brandMult(getCareer())
  takeOrder(shellOrder)
  dive(many(3, 'top_shell', 0.3))
  assert.deepEqual([getCareer().orderLevel.zone_reef, getCareer().lastOrderSpecies.zone_reef], [2, 'top_shell'])
  assert.ok(Math.abs(brandMult({ ...getCareer(), diveRevenue: 0 }) - base - 0.15) < 1e-9)
  sellAll()
  const { money } = getState()
  setBag([fish('top_shell', 0.3)])
  sellAll()
  assert.equal(getState().money, money + 75_000)
  endDay()

  takeOrder(shellOrder)
  assert.ok(depart('zone_reef'))
  dive([fish('top_shell', 0.3)])
  assert.deepEqual([getCareer().orderResult?.main, getCareer().orderLevel.zone_reef], [false, 1])
  endDay()
  takeOrder(shellOrder)
  assert.ok(depart('zone_reef'))
  dive(many(3, 'top_shell', 0.3), true)
  assert.deepEqual(getCareer().orderResult, { main: false, bonus: false })
  assert.equal(getCareer().orderLevel.zone_reef, 1)
})

test('mục tiêu thêm: gãy râu, còn hơi, thêm một con; chưa xong mục tiêu chính thì không tính', () => {
  const main = { species: 'green_lobster' as const, count: 1, cash: 100 }
  const judge = (kind: 'no_damage' | 'air_left' | 'extra', bag: CareerCatch[], airLeft = 1) =>
    judgeOrder({ zone: 'zone_reef', main, bonus: { kind, cash: 50 } }, { bag, airLeft }).bonus
  assert.equal(judge('no_damage', [fish('green_lobster')]), true)
  assert.equal(judge('no_damage', [fish('green_lobster', 1, true)]), false)
  assert.equal(judge('no_damage', []), false)
  assert.equal(judge('air_left', [fish('green_lobster')], 0.2), true)
  assert.equal(judge('air_left', [fish('green_lobster')], 0.19), false)
  assert.equal(judge('extra', many(1, 'green_lobster')), false)
  assert.equal(judge('extra', many(2, 'green_lobster')), true)
})

test('đơn đang làm còn nguyên khi mở lại; bản lưu trước khi có đơn vẫn mở được', () => {
  takeOrder(shellOrder)
  dive(many(2, 'top_shell', 0.3))
  const old = saved()
  continueGame()
  assert.deepEqual(getCareer().order, shellOrder)
  for (const key of ['order', 'orderResult', 'orderPaid', 'orderLevel', 'lastOrderSpecies']) delete old.career[key]
  memory.set(FULL_KEY, JSON.stringify(old))
  continueGame()
  assert.deepEqual([getCareer().order, getCareer().orderLevel.zone_wall, getState().bag.length], [null, 1, 2])
})

test('chưa có kính thì ngất không mất tiền cứu', () => {
  setState({ money: 500_000 })
  dive([], true)
  assert.equal(getState().money, 500_000)
  setCareer({ gear: [...initialCareer().gear, 'mask_old'] })
  assert.ok(sail('zone_reef'))
  dive([], true)
  assert.equal(getState().money, 300_000)
})

test('sắm đồ: khóa theo chặng, trừ đúng tiền, không lùi tài sản, còn nguyên khi mở lại', () => {
  const cheap = TREASURES.find((item) => item.chapter === 'ch0')!
  const house = TREASURES.find((item) => item.chapter === 'ch2')!
  setState({ money: house.price + cheap.price })
  const worth = netWorth(getState().money, 0, getCareer())
  const kit = breathingKit()
  assert.equal(treasureOffer(house.id).kind, 'locked')
  assert.ok(buyTreasure(cheap.id))
  assert.equal(buyTreasure(cheap.id), false)
  setCareer({ chapter: 'ch2' })
  assert.ok(buyTreasure(house.id))
  assert.equal(getState().money, 0)
  assert.equal(netWorth(0, 0, getCareer()), worth)
  assert.deepEqual(breathingKit(), kit)

  const old = saved()
  old.career.treasures.push('dm_mon_da_bo')
  memory.set(FULL_KEY, JSON.stringify(old))
  continueGame()
  assert.deepEqual([...getCareer().treasures].sort(), [cheap.id, house.id].sort())
  delete old.career.treasures
  memory.set(FULL_KEY, JSON.stringify(old))
  continueGame()
  assert.deepEqual(getCareer().treasures, [])
})

test('món sắm: ID không trùng, không lẫn với đồ nghề hay cơ sở, chặng nào cũng có món để mua', () => {
  const ids = TREASURES.map((item) => item.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.ok(![...allGear, ...BUSINESSES.map((item) => item.id)].some((known) => known === id), id)
  const open = new Set(TREASURES.map((item) => item.chapter))
  assert.deepEqual(CHAPTERS.map((item) => item.id).filter((id) => !open.has(id)), [])
})

test('tượng tôm hùm vàng: không mua được, tự có khi lên chặng Tập đoàn, không tính vào tài sản', () => {
  const statue = 'dm_tuong_tom_hum_vang'
  setState({ money: 1e12 })
  assert.equal(buyTreasure(statue), false)
  setCareer({ chapter: 'ch6' })
  const worth = netWorth(1e12, 0, getCareer())
  dive([])
  assert.ok(sail('zone_reef'))
  assert.equal(getCareer().treasures.filter((id) => id === statue).length, 1)
  assert.equal(netWorth(1e12, 0, getCareer()), worth)
})

test('giá báo lúc bắt khớp phiếu cân: theo giá chợ hôm đó, con thứ 11 bán dồn', () => {
  setCareer({ market: { top_shell: 1.2, green_lobster: 0.8 } })
  setState({ bagCapacityKg: 50 })
  startDive()
  for (let i = 0; i < 11; i++) addCatch('top_shell', 0.3)
  addCatch('green_lobster', 1)
  const { bag } = getState()
  const { lines } = quoteBag(bag, getCareer())
  assert.deepEqual(bag.map(catchPrice), lines.map((line) => line.amount))
  assert.equal(catchPrice(bag[11]), 800_000)
  assert.ok(catchPrice(bag[10]) < catchPrice(bag[9]))
})

test('túi chật thì đổi con theo giá chợ hôm đó', () => {
  setCareer({ market: { green_lobster: 0.1, top_shell: 2 } })
  setState({ bagCapacityKg: 1 })
  startDive()
  addCatch('green_lobster', 1)
  assert.ok(addCatch('top_shell', 0.5))
  assert.deepEqual(getState().bag.map(({ species }) => species), ['top_shell'])
})

test('Vách Hòn Mây mở khi có đủ thuyền thúng và bình nhỏ, cửa hàng nói rõ cần cả hai', () => {
  assert.ok(builtZones.includes('zone_wall'))
  const boat = GEAR.find(({ id }) => id === 'boat_basket')!
  assert.equal(describeGear(boat), 'Cùng bình hơi nhỏ thì ra được Vách Hòn Mây')
  setState({ money: 10_000_000, phase: 'market' })
  assert.ok(buyGear('boat_basket'))
  const offer = departOffer('zone_wall')
  assert.ok(offer.kind === 'locked' && offer.reason === 'Cần bình nhỏ', JSON.stringify(offer))
  assert.ok(buyGear('tank_small'))
  assert.equal(departOffer('zone_wall').kind, 'ready')
})
