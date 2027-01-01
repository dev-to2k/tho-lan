// Luật tiền và lưu game, phần không cần trình duyệt. Các ca cơ bản nằm ở economy.test.ts.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  addCatch, backToTitle, buyUpgrade, canSave, continueGame, finishDive, formatMoney, handleBlackout, loadSettings, newDay,
  newGame, readSave, saleAmount, sellAll, startDive, swimSpeed,
} from '../src/game/actions.ts'
import { initialState, SPECIES } from '../src/game/balance.ts'
import { getState, setState } from '../src/game/store.ts'

const SAVE = 'tho-lan.save'
const SETTINGS = 'tho-lan.settings'
const memory = new Map<string, string>()
let storageFull = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem(key: string, value: string) {
      if (storageFull) throw new Error('QuotaExceededError')
      memory.set(key, value)
    },
  },
})

beforeEach(() => {
  memory.clear()
  storageFull = false
  newGame()
})

/** Mất hết trạng thái trong bộ nhớ, chỉ còn dữ liệu đã lưu. */
function reopen() {
  setState(initialState())
  continueGame()
}

function blackoutWith(catches: number) {
  startDive()
  for (let i = 0; i < catches; i++) addCatch('green_lobster', 0.8)
  handleBlackout()
  finishDive()
}

function catchAndBoard() {
  startDive()
  addCatch('green_lobster', 0.8)
  finishDive()
}

test('ngất túi rỗng: lượt sau bán đủ giá', () => {
  blackoutWith(0)
  newDay()
  catchAndBoard()
  assert.equal(saleAmount(), 800_000)
})

test('ngất, tải lại rồi tắt trang giữa lượt kế: hàng nửa giá còn nguyên, bán xong thì lượt sau đủ giá', () => {
  blackoutWith(1)
  reopen()
  startDive()
  reopen()
  assert.equal(getState().bag.length, 1)
  finishDive()
  assert.equal(sellAll(), 400_000)
  newDay()
  catchAndBoard()
  assert.equal(saleAmount(), 800_000)
})

test('tải lại ở màn ngất: phí cứu trừ một lần, hàng còn và vẫn nửa giá', () => {
  setState({ money: 500_000, upgrades: ['mask_old'] }) // chưa có mặt nạ thì được cứu miễn phí
  startDive()
  addCatch('green_lobster', 0.8)
  handleBlackout()
  reopen()
  reopen()
  assert.equal(getState().money, 300_000)
  finishDive()
  assert.equal(sellAll(), 400_000)
})

test('tắt trang giữa lượt nhiều lần: không trừ tiền, giữ túi, vẫn là ngày đó', () => {
  setState({ money: 500_000, upgrades: ['mask_old'] })
  startDive()
  for (const count of [1, 2, 3]) {
    addCatch('top_shell', 0.3)
    reopen()
    assert.equal(getState().money, 500_000)
    assert.equal(getState().bag.length, count)
    assert.equal(getState().day, 1)
  }
})

test('chưa có kính: ngất không mất tiền, hàng vẫn chỉ bán nửa giá', () => {
  setState({ money: 150_000 })
  blackoutWith(1)
  assert.equal(getState().money, 150_000)
  assert.equal(sellAll(), 400_000)
})

test('về màn hình chính giữa lượt: lần sau lặn tiếp, không mất gì', () => {
  setState({ money: 500_000, upgrades: ['mask_old'] })
  startDive()
  addCatch('top_shell', 0.3)
  backToTitle()
  assert.equal(readSave()?.diving, true)
  reopen()
  assert.equal(getState().money, 500_000)
  assert.equal(getState().bag.length, 1)
})

test('mở lại sau khi bán rồi mua: tiền, nợ và đồ nghề còn nguyên', () => {
  setState({ money: 100_000 })
  catchAndBoard()
  sellAll()
  reopen()
  assert.equal(getState().money, 900_000)
  assert.equal(getState().totalEarned, 800_000)
  assert.equal(getState().debt, 0)
  buyUpgrade('fins_basic')
  reopen()
  assert.equal(getState().money, 100_000)
  assert.deepEqual(getState().upgrades, ['fins_basic'])
  assert.equal(swimSpeed(), 1.9)
})

test('tải lại ở chợ thì vẫn ở chợ ngày đó, bán và mua được, bấm ngày mới mới sang ngày', () => {
  setState({ money: 300_000 })
  catchAndBoard()
  for (let i = 0; i < 2; i++) {
    reopen()
    assert.equal(getState().phase, 'market')
    assert.equal(getState().day, 1)
  }
  assert.equal(sellAll(), 800_000)
  assert.ok(buyUpgrade('mask_old'))
  reopen()
  assert.equal(getState().phase, 'market')
  assert.deepEqual(getState().upgrades, ['mask_old'])
  newDay()
  assert.equal(getState().phase, 'surface')
  assert.equal(getState().day, 2)
  reopen()
  assert.equal(getState().phase, 'surface')
  assert.equal(getState().day, 2)
})

test('lặn xong tải lại ở chợ vẫn được tính là một ngày', () => {
  catchAndBoard()
  sellAll()
  reopen()
  finishDive()
  newDay()
  assert.equal(getState().day, 2)
})

test('tiền bằng 0 và ngất nhiều lần vẫn kiếm lại được', () => {
  for (let i = 0; i < 5; i++) {
    blackoutWith(0)
    newDay()
  }
  assert.equal(getState().money, 0)
  assert.equal(getState().phase, 'surface')
  startDive()
  assert.ok(addCatch('top_shell', SPECIES.top_shell.kgMin))
  finishDive()
  assert.ok(sellAll() > 0)
})

test('tiền hàng trăm tỷ: bán, lưu, mở lại vẫn đúng từng đồng', () => {
  setState({ money: 987_654_321_000 })
  catchAndBoard()
  sellAll()
  reopen()
  assert.equal(getState().money, 987_655_121_000)
  assert.equal(formatMoney(getState().money), '987.655.121.000đ')
})

test('bấm ngẫu nhiên 5.000 lần: tiền luôn là số nguyên không âm', () => {
  const actions = [
    startDive, handleBlackout, finishDive, sellAll, newDay, reopen,
    () => addCatch('top_shell', 0.37), () => addCatch('green_lobster', 0.55, true), () => buyUpgrade('fins_basic'),
  ]
  let seed = 7
  for (let i = 0; i < 5000; i++) {
    seed = (seed * 48271) % 2147483647
    actions[seed % actions.length]()
    const { money } = getState()
    assert.ok(Number.isSafeInteger(money) && money >= 0, `bước ${i}: ${money}`)
  }
  assert.ok(getState().totalEarned > 0)
})

const good = { version: 1, money: 1, debt: 1, day: 1, totalEarned: 1, saleMult: 1, bag: [], upgrades: [], diving: false }
const broken: Record<string, unknown> = {
  'phiên bản cũ': { ...good, version: 0 },
  'tiền âm': { ...good, money: -5 },
  'tiền là chữ': { ...good, money: '500' },
  'con vật lạ': { ...good, bag: [{ id: 1, species: 'toString', weightKg: 1 }] },
  'túi có chỗ trống': { ...good, bag: [null] },
  'đồ nghề lạ': { ...good, upgrades: ['tau_ngam'] },
  'chỉ là một số': 7,
  'danh sách rỗng': [],
}
for (const [name, data] of Object.entries(broken)) {
  test(`dữ liệu lưu hỏng (${name}): không nhận, không tự xóa`, () => {
    const text = JSON.stringify(data)
    memory.set(SAVE, text)
    assert.equal(readSave(), null)
    backToTitle()
    assert.equal(memory.get(SAVE), text)
  })
}

test('dữ liệu lưu mẫu không hỏng thì nhận', () => {
  memory.set(SAVE, JSON.stringify(good))
  assert.equal(readSave()?.money, 1)
})

test('bắt đầu ván mới không xóa mất bản lưu đọc không được', () => {
  const old = JSON.stringify({ ...good, version: 2, money: 9_000_000 })
  memory.set(SAVE, old)
  newGame()
  assert.ok([...memory.values()].includes(old))
})

test('cài đặt lưu hỏng: giữ chất lượng đang dùng', () => {
  for (const bad of ['{hong', '5', '"x"', '[]', '{"quality":"ultra","muted":"co"}']) {
    setState({ quality: 'low' })
    memory.set(SETTINGS, bad)
    assert.equal(loadSettings(), false)
    assert.equal(getState().quality, 'low')
    assert.equal(getState().muted, false)
  }
})

test('bộ nhớ trình duyệt đầy: vẫn bán và mua được', () => {
  storageFull = true
  assert.equal(canSave(), false)
  catchAndBoard()
  sellAll()
  assert.ok(buyUpgrade('fins_basic'))
  newDay()
  assert.equal(getState().phase, 'surface')
})
