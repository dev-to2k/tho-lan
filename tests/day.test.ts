import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import type { SpeciesId } from '../src/game/types.ts'

// Chế độ ngày chơi đọc địa chỉ trang đúng một lần lúc nạp file, nên phải đặt trước rồi mới nạp.
const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) },
})
Object.defineProperty(globalThis, 'location', { configurable: true, value: { hash: '#ngay', search: '' } })

const { addCatch, backToTitle, continueGame, finishDive, handleBlackout, newGame, startDive } = await import('../src/game/actions.ts')
const { getCareer, setCareer } = await import('../src/game/career/career.ts')
const { judgeOrder } = await import('../src/game/career/orders.ts')
const { canTravel, endVoyage, getDay, goalOf, jobResults, nextStep, startMorning, starterGear, todayPlan, travelSpots } = await import('../src/game/day.ts')
const { acceptJob, buyStarter, interact, leaveShop, skipToSea, sleep, spotLabel, weighIn } = await import('../src/game/dayActions.ts')
const { getState, setState } = await import('../src/game/store.ts')

const KG = 0.3
const money = () => getState().money

/** Xuống nước, nhặt chừng này con rồi lên bờ. Đi thuyền thì qua cả hai chuyến. */
function dive(count: number, { species = 'top_shell' as SpeciesId, kg = KG, faints = false, damaged = false } = {}) {
  const isBoat = todayPlan().go === 'boat'
  interact(isBoat ? 'boat' : 'beach')
  if (isBoat) endVoyage()
  assert.equal(getState().phase, 'surface')
  startDive()
  for (let i = 0; i < count; i++) assert.ok(addCatch(species, kg, damaged))
  if (faints) handleBlackout()
  finishDive()
  if (getState().phase === 'voyage') endVoyage()
  assert.equal(getState().phase, 'shore')
}

function takeTodayJob() {
  interact('board')
  assert.equal(getDay().panel, 'job')
  acceptJob()
  assert.deepEqual([getState().phase, getDay().panel, getDay().job], ['shore', null, todayPlan().id])
}

/** Cân trên bến, trả về số tiền nhận được. */
function weigh() {
  const before = money()
  interact('scale')
  assert.equal(getDay().panel, 'weigh')
  weighIn()
  return money() - before
}

function shopFor(id: 'mask_old' | 'bag_net') {
  interact('shop')
  assert.equal(getDay().panel, 'shop')
  const hasGift = buyStarter(id)
  assert.equal(hasGift, id === 'bag_net')
  assert.equal(buyStarter(id), false)
  leaveShop()
  assert.deepEqual([getState().phase, getDay().panel], ['shore', null])
}

function goToBed() {
  interact('home')
  assert.equal(getDay().panel, 'sleep')
  sleep()
}

/** Tới lúc cầm giỏ xong, đứng trước bảng việc. */
const openDay = () => interact('scale')

function playMorning(shells = 2) {
  openDay()
  takeTodayJob()
  dive(shells)
  return weigh()
}

function playFirstDay() {
  playMorning()
  shopFor('mask_old')
  takeTodayJob()
  dive(2)
  weigh()
  shopFor('bag_net')
}

/** Tắt trang rồi mở lại: dữ liệu trong máy giữ nguyên, trạng thái trong bộ nhớ mất sạch. */
function reload() {
  const onDisk = [...memory]
  newGame()
  setCareer({ blackedOut: false })
  memory.clear()
  for (const [key, value] of onDisk) memory.set(key, value)
  backToTitle()
  continueGame()
}

function snapshot() {
  const { job, isBack, settled, carrying, part } = getDay()
  const { bag, day, saleMult, bagCapacityKg } = getState()
  const { gear, orderPaid, orderResult } = getCareer()
  return {
    job, isBack, settled, carrying, part, day, saleMult, bagCapacityKg, orderPaid, orderResult, plan: todayPlan(),
    bag: bag.map(({ species, weightKg }) => [species, weightKg]), gear: [...gear].sort(), money: money(), next: nextStep(),
  }
}

/** Trước và sau khi tải lại phải y nhau, và người chơi đứng trên bến. */
function surviveReload(step: string) {
  const before = snapshot()
  reload()
  assert.deepEqual(snapshot(), before, `tải lại lúc ${step}`)
  assert.equal(getState().phase, 'shore', `tải lại lúc ${step}`)
}

beforeEach(() => {
  mock.restoreAll()
  memory.clear()
  newGame()
})

// --- Đường chính ---

test('địa chỉ #ngay mở ván mới trên bến: 0 đồng, không nợ, đang vác giỏ', () => {
  assert.deepEqual([money(), getState().debt, getState().day, getState().phase], [0, 0, 1, 'shore'])
  assert.deepEqual([getDay().active, getDay().part, getDay().carrying, todayPlan().id], [true, 'morning', true, 'job_day1'])
  assert.equal(nextStep().spot, 'scale')
  assert.equal(goalOf(), null)
})

test('đang vác giỏ chỉ làm được một việc là đặt lên cân', () => {
  for (const spot of ['board', 'shop', 'beach', 'boat', 'home', 'tu', 'may', 'hai'] as const) assert.equal(spotLabel(spot), null, spot)
  interact('scale')
  assert.equal(getDay().carrying, false)
  assert.equal(nextStep().spot, 'board')
  assert.equal(money(), 0)
})

test('chưa nhận việc thì chưa xuống nước được', () => {
  openDay()
  assert.deepEqual([spotLabel('beach'), spotLabel('boat'), spotLabel('home')], [null, null, null])
  takeTodayJob()
  assert.ok(spotLabel('beach'))
  assert.equal(spotLabel('boat'), null)
})

test('trọn ngày đầu: 200 nghìn, kính, 200 nghìn, túi, que, ngủ, rồi việc 3 đi thuyền', () => {
  openDay()
  takeTodayJob()
  assert.equal(nextStep().spot, 'beach')
  assert.equal(getCareer().order?.shiftTimeSec, 90)
  interact('beach')
  assert.equal(getState().phase, 'surface')
  startDive()
  addCatch('top_shell', KG)
  assert.deepEqual([goalOf()?.done, goalOf()?.need], [1, 2])
  addCatch('top_shell', KG)
  finishDive()
  assert.deepEqual([getState().phase, getDay().part, nextStep().spot], ['shore', 'morning', 'scale'])
  assert.equal(weigh(), 200_000)
  assert.equal(nextStep().spot, 'shop')

  shopFor('mask_old')
  assert.deepEqual([money(), getDay().part, todayPlan().id, getState().day], [0, 'afternoon', 'job_day2', 1])
  assert.equal(nextStep().spot, 'board')
  takeTodayJob()
  dive(2)
  assert.equal(getDay().part, 'evening')
  assert.equal(weigh(), 200_000)

  assert.equal(nextStep().spot, 'shop')
  shopFor('bag_net')
  assert.equal(money(), 50_000)
  assert.ok(getCareer().gear.includes('tool_lure'))
  assert.equal(nextStep().spot, 'home')
  goToBed()
  assert.deepEqual([getState().phase, getState().day, getDay().part, money()], ['shore', 2, 'morning', 50_000])
  assert.deepEqual([todayPlan().id, todayPlan().go, getDay().job], ['job_day3', 'boat', null])

  takeTodayJob()
  assert.equal(nextStep().spot, 'boat')
  interact('boat')
  assert.equal(getState().phase, 'voyage')
  endVoyage()
  startDive()
  addCatch('green_lobster', 0.5)
  finishDive()
  assert.deepEqual([getState().phase, getDay().isBack], ['voyage', true])
  endVoyage()
  const before = money()
  weigh()
  assert.ok(money() >= before + 150_000 + 80_000)
  assert.equal(getDay().part, 'evening')
  goToBed()
  assert.equal(todayPlan().id, 'order')
})

// --- Nhánh ---

test('bắt thiếu: bán được một ổ, không thưởng, hôm sau lặp lại việc 1 và tiền giữ nguyên', () => {
  assert.equal(playMorning(1), 75_000)
  assert.deepEqual([getDay().part, nextStep().spot], ['evening', 'home'])
  goToBed()
  assert.deepEqual([getState().day, todayPlan().id, money()], [2, 'job_day1', 75_000])
  assert.equal(getDay().carrying, false)
})

test('tay không vẫn cân được, không kẹt ở bước cân', () => {
  assert.equal(playMorning(0), 0)
  assert.equal(nextStep().spot, 'home')
  goToBed()
  assert.equal(todayPlan().id, 'job_day1')
})

test('đủ kính mà chiều bắt thiếu: hôm sau lại là việc 2', () => {
  playMorning()
  shopFor('mask_old')
  takeTodayJob()
  dive(1)
  assert.equal(weigh(), 75_000)
  goToBed()
  assert.deepEqual([todayPlan().id, money()], ['job_day2', 75_000])
  takeTodayJob()
  dive(2)
  weigh()
  assert.equal(nextStep().spot, 'shop')
})

test('ngất khi chưa có kính: không trừ tiền, không thưởng, hàng nửa giá', () => {
  setState({ money: 90_000 })
  openDay()
  takeTodayJob()
  dive(2, { faints: true })
  assert.equal(money(), 90_000)
  assert.ok(jobResults().every(({ isDone }) => !isDone))
  assert.equal(weigh(), 75_000)
  goToBed()
  assert.deepEqual([todayPlan().id, money(), getCareer().blackedOut], ['job_day1', 165_000, false])
})

test('ngất tay không rồi cân: không mất gì, không được gì', () => {
  openDay()
  takeTodayJob()
  dive(0, { faints: true })
  assert.equal(weigh(), 0)
  assert.equal(nextStep().spot, 'home')
})

test('sáng ngất mà vẫn đủ tiền kính: lượt chiều làm đủ thì vẫn được thưởng', () => {
  setState({ money: 150_000 })
  openDay()
  takeTodayJob()
  dive(2, { faints: true })
  weigh()
  shopFor('mask_old')
  takeTodayJob()
  dive(2)
  assert.equal(weigh(), 200_000)
})

test('bắt 3 ổ thì có thưởng thêm 30 nghìn', () => {
  assert.equal(playMorning(3), 225_000 + 50_000 + 30_000)
  assert.equal(nextStep().spot, 'shop')
})

test('bấm cân hai lần chỉ nhận tiền một lần', () => {
  openDay()
  takeTodayJob()
  dive(2)
  interact('scale')
  weighIn()
  weighIn()
  assert.equal(money(), 200_000)
  interact('scale')
  assert.notEqual(getDay().panel, 'weigh')
  weighIn()
  assert.equal(money(), 200_000)
})

test('chưa có túi thì kệ chỉ bày món kế tiếp, không đủ tiền thì không mua được', () => {
  assert.equal(starterGear()?.id, 'mask_old')
  openDay()
  interact('shop')
  assert.equal(buyStarter('mask_old'), false)
  leaveShop()
  assert.deepEqual([money(), getState().phase, todayPlan().id, nextStep().spot], [0, 'shore', 'job_day1', 'board'])
  takeTodayJob()
  dive(2)
  weigh()
  shopFor('mask_old')
  takeTodayJob()
  dive(2)
  weigh()
  shopFor('bag_net')
  assert.equal(starterGear(), undefined)
  interact('shop')
  assert.equal(getState().phase, 'market')
})

test('đi nhanh chỉ mở từ ngày 2 và chỉ tới được chỗ xuống nước của hôm nay', () => {
  assert.equal(canTravel(), false)
  playFirstDay()
  goToBed()
  assert.equal(canTravel(), true)
  assert.ok(travelSpots().includes('boat') && !travelSpots().includes('beach'))
})

test('đã đi lặn về thì không nhận việc và không xuống nước lần nữa', () => {
  playMorning(1)
  assert.deepEqual([spotLabel('board'), spotLabel('beach'), spotLabel('boat')], [null, null, null])
  skipToSea()
  assert.equal(getState().phase, 'shore')
})

test('"Ra khơi luôn" nhận việc và đi, lên bờ vẫn có thưởng', () => {
  playFirstDay()
  goToBed()
  skipToSea()
  assert.deepEqual([getState().phase, getDay().job], ['voyage', 'job_day3'])
  endVoyage()
  startDive()
  addCatch('green_lobster', 0.5, true)
  finishDive()
  endVoyage()
  assert.deepEqual(jobResults().map(({ isDone }) => isDone), [true, false])
})

test('ngất ở chuyến đi thuyền thì về thẳng bến', () => {
  playFirstDay()
  goToBed()
  takeTodayJob()
  interact('boat')
  endVoyage()
  startDive()
  handleBlackout()
  finishDive()
  assert.equal(getState().phase, 'shore')
  assert.ok(money() >= 0)
})

// --- Tải lại trang ---

test('tải lại trang ở từng bước trên bến đều về đúng chỗ', () => {
  surviveReload('đang vác giỏ')
  openDay()
  surviveReload('vừa đặt giỏ')
  takeTodayJob()
  surviveReload('đã nhận việc 1')
  dive(2)
  surviveReload('vừa lên bờ')
  assert.equal(weigh(), 200_000)
  surviveReload('cân xong')
  shopFor('mask_old')
  surviveReload('buổi chiều')
  takeTodayJob()
  surviveReload('đã nhận việc 2')
  dive(2)
  weigh()
  surviveReload('chiều cân xong')
  shopFor('bag_net')
  surviveReload('mua túi xong')
  goToBed()
  surviveReload('sáng ngày 2')
  takeTodayJob()
  surviveReload('đã nhận việc 3')
})

test('mua kính rồi tắt trang ngay trên kệ: mở lại vẫn có việc buổi chiều để làm', () => {
  playMorning()
  interact('shop')
  buyStarter('mask_old')
  reload()
  assert.deepEqual([todayPlan().id, getDay().part, nextStep().spot], ['job_day2', 'afternoon', 'board'])
})

test('tải lại khi đang mở bảng: việc chưa nhận vẫn chưa nhận, hàng chưa cân vẫn còn', () => {
  openDay()
  interact('board')
  reload()
  assert.deepEqual([getState().phase, getDay().panel, getDay().job], ['shore', null, null])
  takeTodayJob()
  dive(2)
  interact('scale')
  reload()
  assert.deepEqual([getState().phase, getDay().panel, getDay().isBack], ['shore', null, true])
  assert.equal(weigh(), 200_000)
})

test('tải lại khi đang lặn: lặn tiếp với hàng trong túi, tiền và ngày giữ nguyên', () => {
  setState({ money: 40_000 })
  openDay()
  takeTodayJob()
  interact('beach')
  startDive()
  addCatch('top_shell', KG)
  reload()
  assert.deepEqual([getState().phase, getState().bag.length, money(), getState().day], ['surface', 1, 40_000, 1])
  assert.deepEqual([getDay().job, getDay().isBack], ['job_day1', false])
  addCatch('top_shell', KG)
  finishDive()
  assert.equal(weigh(), 200_000)
})

test('tải lại ở màn ngất: lượt đó coi như xong, không lặn bù được', () => {
  openDay()
  takeTodayJob()
  interact('beach')
  startDive()
  addCatch('top_shell', KG)
  addCatch('top_shell', KG)
  handleBlackout()
  reload()
  assert.equal(getState().phase, 'shore')
  assert.deepEqual([getDay().isBack, nextStep().spot], [true, 'scale'])
})

test('tải lại trên thuyền: lúc đi thì về bến với việc đã nhận, lúc về thì hàng còn nguyên', () => {
  playFirstDay()
  goToBed()
  takeTodayJob()
  interact('boat')
  reload()
  assert.deepEqual([getState().phase, getDay().isBack, nextStep().spot], ['shore', false, 'boat'])
  interact('boat')
  endVoyage()
  startDive()
  addCatch('green_lobster', 0.5)
  finishDive()
  assert.equal(getState().phase, 'voyage')
  reload()
  assert.deepEqual([getState().phase, getDay().isBack, getState().bag.length, nextStep().spot], ['shore', true, 1, 'scale'])
})

test('bản ghi ngày hỏng thì mở lại buổi sáng, không văng', () => {
  playMorning(1)
  memory.set('tho-lan.day', '{hỏng')
  backToTitle()
  continueGame()
  assert.deepEqual([getState().phase, getDay().part, money()], ['shore', 'morning', 75_000])
})

// --- Ngày thường ---

test('ngày thường: đơn nào cũng hợp lệ, làm được và nhận đúng thưởng', () => {
  setCareer({ gear: [...getCareer().gear, 'mask_old', 'bag_net', 'tool_lure'] })
  playLobsterDay()
  const seen = new Set<string>()
  for (let round = 0; round < 60; round++) {
    const level = 1 + (round % 4)
    setCareer({ orderLevel: { ...getCareer().orderLevel, zone_reef: level } })
    startMorning()
    const { id, go, zone, main, bonus } = todayPlan()
    seen.add(`${main.species}-${level}`)
    assert.deepEqual([id, go, zone], ['order', 'boat', 'zone_reef'])
    assert.ok(Number.isInteger(main.count) && main.count > 0)
    assert.ok(main.cash > 0 && main.cash % 10_000 === 0)
    assert.ok(bonus && bonus.cash > 0 && bonus.cash % 10_000 === 0 && bonus.cash < main.cash)
    assert.notEqual(main.species, getCareer().lastOrderSpecies.zone_reef)
    for (const { text, need, reward } of jobResults()) assert.ok(text && !text.includes('undefined') && need > 0 && reward > 0)
    const bag = Array.from({ length: main.count + 1 }, (_, i) => ({ id: i, species: main.species, weightKg: 0.3, damaged: false }))
    assert.deepEqual(judgeOrder(todayPlan(), { bag, airLeft: 0 }), { main: true, bonus: true })
    assert.equal(judgeOrder(todayPlan(), { bag: bag.slice(2), airLeft: 0 }).main, false)
    setCareer({ lastOrderSpecies: { zone_reef: main.species } })
  }
  assert.equal(seen.size, 4, [...seen].join())
})

test('ngày thường chơi trọn vòng: thưởng vào tiền, đơn sau đổi loài, tải lại không đổi đơn', () => {
  setCareer({ gear: [...getCareer().gear, 'mask_old', 'bag_net', 'tool_lure'] })
  playLobsterDay()
  const { species, count } = todayPlan().main
  surviveReload('sáng ngày thường')
  takeTodayJob()
  dive(count, { species: species as SpeciesId })
  const [main] = jobResults()
  assert.ok(main.isDone)
  const before = money()
  weigh()
  assert.ok(money() >= before + main.reward)
  goToBed()
  assert.notEqual(todayPlan().main.species, species)
})

/** Bắt con tôm đầu đời cho qua việc 3. */
function playLobsterDay() {
  startMorning()
  takeTodayJob()
  dive(1, { species: 'green_lobster', kg: 0.5 })
  weigh()
  goToBed()
}
