// Tiền và lưu game qua giao diện thật: bấm dồn, tải lại trang, dữ liệu hỏng, bị chặn lưu, hai tab.
import assert from 'node:assert/strict'
import { after, afterEach, test } from 'node:test'
import { closeAll, openGame, step, takeClock, type ProfileName, type Session } from './browser.ts'
import { createDiver, enterSea, press } from './diver.ts'

let opened: Session | undefined

// trang cũ để mở sẽ làm chậm bài sau
afterEach(() => opened?.context.close())
after(closeAll)

const SAVE = 'tho-lan.save'
const FRESH = { version: 1, money: 0, debt: 0, day: 1, totalEarned: 0, saleMult: 1, bag: [], upgrades: [], diving: false }
const lobster = (id: number) => ({ id, species: 'green_lobster', weightKg: 0.5, damaged: false })

// Không bài nào ở đây nhìn cảnh 3D, bỏ lệnh vẽ để tải lại trang nhanh gấp đôi.
const NO_DRAW = `for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
  WebGL2RenderingContext.prototype[name] = () => {}
}
`

async function open(profile: ProfileName, script = '') {
  opened = await openGame(profile, { initScript: NO_DRAW + script })
  return opened
}

/** Chỉ đặt một lần, tải lại trang thì giữ dữ liệu game tự lưu. */
function openWithText(profile: ProfileName, text: string) {
  return open(profile, `if (!localStorage.getItem('seeded')) {
    localStorage.setItem('seeded', '1')
    localStorage.setItem('${SAVE}', ${JSON.stringify(text)})
  }`)
}

const openWithSave = (profile: ProfileName, data: object) => openWithText(profile, JSON.stringify({ ...FRESH, ...data }))

const read = ({ page }: Session) => page.evaluate(() => (window as any).__qa.getState())

async function reload({ page }: Session) {
  await page.reload()
  await takeClock(page)
}

async function dive(session: Session) {
  const diver = await createDiver(session)
  await diver.hold('down', true)
  await diver.wait(2)
  await diver.hold('down', false)
  assert.equal((await read(session)).phase, 'diving')
  return diver
}

/** Lượt mới bắt đầu ngay cạnh thuyền: hụp xuống, ngoi lên rồi giữ nút. */
async function visitMarket(session: Session) {
  const diver = await dive(session)
  await diver.goUp()
  await diver.grab(1)
  assert.equal((await read(session)).phase, 'market')
}

/** Gõ dồn vào đúng một chỗ, kể cả khi nút đã biến mất. */
async function hammer({ page, profile }: Session, label: RegExp) {
  const button = page.getByRole('button', { name: label })
  // danh sách đồ nghề dài hơn màn điện thoại, phải cuộn tới nút
  await button.scrollIntoViewIfNeeded()
  const box = await button.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  for (let i = 0; i < 5; i++) {
    if (profile === 'phone') await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
  }
}

async function marketText({ page }: Session) {
  const text = await page.locator('.market').innerText()
  assert.doesNotMatch(text, /NaN|e\+|Infinity|undefined/)
  return text
}

async function sellAndBuyFast(session: Session, betweenThem: () => Promise<void>) {
  await enterSea(session, /Chơi tiếp/)
  await visitMarket(session)
  await hammer(session, /Bán hết/)
  const sold = await read(session)
  assert.equal(sold.phase, 'market', 'bấm dồn không rơi trúng nút khác')
  assert.equal(sold.money, 1_000_000)
  await betweenThem()
  await hammer(session, /800\.000đ/)
  const bought = await read(session)
  assert.equal(bought.phase, 'market')
  assert.equal(bought.money, 200_000)
  assert.deepEqual(bought.upgrades, ['fins_basic'])
}

test('bấm dồn Bán hết và Mua chỉ tính một lần: desktop', async () => {
  const session = await openWithSave('desktop', { bag: [lobster(1), lobster(2)] })
  await sellAndBuyFast(session, async () => {})
  assert.deepEqual(session.errors, [])
})

test('bấm dồn Bán hết và Mua, tải lại trang sau mỗi lần: phone', async () => {
  const session = await openWithSave('phone', { bag: [lobster(1), lobster(2)] })
  await sellAndBuyFast(session, async () => {
    await reload(session)
    await press(session, /Chơi tiếp/)
    const { phase, day, money, bag } = await read(session)
    assert.deepEqual([phase, day], ['market', 1], 'tải lại ở chợ thì vẫn ở chợ ngày đó')
    assert.equal(money, 1_000_000)
    assert.equal(bag.length, 0)
  })
  await reload(session)
  await press(session, /Chơi tiếp/)
  const { money, upgrades } = await read(session)
  assert.equal(money, 200_000)
  assert.deepEqual(upgrades, ['fins_basic'])
  assert.deepEqual(session.errors, [])
})

test('tải lại trang giữa lượt lặn: lặn tiếp đúng chỗ, giữ hàng, không trừ tiền', async () => {
  const session = await openWithSave('desktop', { money: 300_000, bag: [lobster(1)] })
  await enterSea(session, /Chơi tiếp/)
  await dive(session)
  const before = await read(session)
  await reload(session)
  await enterSea(session, /Tiếp tục lặn/)
  const after = await read(session)
  assert.equal(after.money, 300_000)
  assert.equal(after.bag.length, 1)
  assert.ok(after.oxygen <= before.oxygen + 0.5, `hơi không hồi: ${before.oxygen} rồi ${after.oxygen}`)
  assert.ok(Math.abs(after.player.y - before.player.y) < 1, `độ sâu: ${before.player.y} rồi ${after.player.y}`)
  assert.deepEqual(session.errors, [])
})

test('dữ liệu lưu hỏng: màn hình chính vẫn hiện và chơi được', async () => {
  const session = await openWithText('desktop', '{hong')
  const { page } = session
  const assertNoSave = async () => {
    assert.ok(await page.getByRole('button', { name: 'Bắt đầu' }).isVisible())
    assert.equal(await page.getByRole('button', { name: /Chơi tiếp/ }).count(), 0)
  }
  await assertNoSave()
  await page.evaluate((key: string) => localStorage.setItem(key, '{"version":1,"money":null,"bag":[null]}'), SAVE)
  await reload(session)
  await assertNoSave()
  await enterSea(session, 'Bắt đầu')
  assert.equal((await read(session)).phase, 'surface')
  assert.deepEqual(session.errors, [])
})

test('trình duyệt chặn lưu: có báo trước và vẫn chơi được', async () => {
  const session = await open('phone', `Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('chặn', 'SecurityError') },
  })`)
  assert.ok(await session.page.getByText('Trình duyệt này không cho lưu').isVisible())
  await enterSea(session, 'Bắt đầu')
  await visitMarket(session)
  await enterSea(session, /Ngày mới/)
  await dive(session)
  assert.deepEqual(session.errors, [])
})

test('tiền hàng trăm tỷ hiện đủ số trên màn chợ', async () => {
  const session = await openWithSave('phone', { money: 987_654_321_000, bag: [lobster(1)] })
  const { page } = session
  await enterSea(session, /Chơi tiếp/)
  await visitMarket(session)
  assert.ok((await marketText(session)).includes('987.654.321.000đ'))
  await press(session, /Bán hết/)
  assert.ok((await marketText(session)).includes('987.654.821.000đ'))
  const box = await page.locator('.market .money').boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width, 'số tiền không tràn màn hình')
})

test('hết tiền, ngất túi rỗng: lượt sau vẫn lặn được và bán đủ giá', async () => {
  const session = await open('desktop')
  await enterSea(session, 'Bắt đầu')
  await dive(session)
  await step(session.page, 52)
  assert.equal((await read(session)).phase, 'blackout')
  await press(session, 'Lên thuyền')
  assert.equal((await read(session)).money, 0)
  await marketText(session)
  await enterSea(session, /Ngày mới/)

  const diver = await createDiver(session)
  const shell = (await diver.read()).creatures.find((c: any) => c.species === 'top_shell')
  await diver.pickShell(shell.index)
  await diver.board()
  const { bag } = await read(session)
  assert.equal(bag.length, 1)
  await press(session, /Bán hết/)
  const { money } = await read(session)
  assert.ok(money > 0, 'kiếm lại được tiền')
  assert.deepEqual(session.errors, [])
  assert.equal(money, Math.round((bag[0].weightKg * 250_000) / 1000) * 1000, 'bán đủ giá')
})

test('hai tab: tab cũ không ghi đè tiền của tab mới', async () => {
  const old = await openWithSave('desktop', { bag: [lobster(1)] })
  await enterSea(old, /Chơi tiếp/)
  await visitMarket(old)

  const page = await old.context.newPage()
  await page.goto(old.url)
  await takeClock(page)
  const fresh = { ...old, page }
  await press(fresh, /Chơi tiếp/)
  await press(fresh, /Bán hết/)
  assert.equal((await read(fresh)).money, 500_000)

  await old.page.bringToFront()
  await old.page.waitForFunction(() => (window as any).__qa.getState().phase === 'title', null, { timeout: 5_000 })
  const saved = await page.evaluate((key: string) => JSON.parse(localStorage.getItem(key)!), SAVE)
  assert.equal(saved.money, 500_000)
})
