// Ngày đầu từ tay trắng trên điện thoại nằm ngang: nhặt ốc, bán, mua món đầu tiên mua nổi, sang ngày hai.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, shot } from './browser.ts'
import { createDiver, enterSea, press } from './diver.ts'

after(closeAll)

const SCREEN = { width: 844, height: 390 }
const SHIFT_SEC = 90
const AIR_SEC = 45
/** Món rẻ nhất trên kệ là túi lưới. Ba ổ ốc nhỏ nhất, 0,2 kg mỗi ổ, cũng vừa đủ tiền này. */
const CHEAPEST_GEAR = 150_000
const MOST_NESTS = 3

const reading = (text: string) => Number(text.replace(/\D/g, ''))

test('điện thoại 844x390: trọn ngày đầu từ 0 đồng', async () => {
  const session = await openGame('phone', { context: { viewport: SCREEN } })
  const { page, errors } = session
  const diver = await createDiver(session)
  await enterSea(session, 'Bắt đầu')

  const start = await diver.read()
  assert.deepEqual([start.money, start.debt, start.day, start.bag.length], [0, 0, 1, 0], 'bắt đầu từ tay trắng')
  assert.equal(start.bagCapacityKg, 1.2)
  assert.deepEqual(start.upgrades, [], 'chưa có kính, túi hay que')
  assert.ok(start.shiftLeft > SHIFT_SEC - 2 && start.shiftLeft <= SHIFT_SEC, `ca đầu 90 giây, đang là ${start.shiftLeft}`)
  assert.equal(start.oxygenMax, AIR_SEC)

  const distance = ({ position }: any) => Math.hypot(position.x - start.position.x, position.z - start.position.z)
  const nests = start.creatures.filter((c: any) => c.species === 'top_shell').sort((a: any, b: any) => distance(a) - distance(b))
  const bagValue = async () => reading(await page.locator('.bag-value').innerText())
  for (const nest of nests.slice(0, MOST_NESTS)) {
    if ((await bagValue()) >= CHEAPEST_GEAR) break
    await diver.pickShell(nest.index)
  }
  const offeredAtSea = await bagValue()
  assert.ok(offeredAtSea >= CHEAPEST_GEAR, `ba ổ gần thuyền phải đủ tiền mua món đầu, túi mới có ${offeredAtSea}đ`)
  await shot(session, 'ngay-dau-1-nhat-oc')

  await diver.board()
  const ashore = await diver.read()
  assert.equal(ashore.phase, 'market', 'giữ nút cạnh thuyền thì lên bờ')
  assert.ok(ashore.shiftLeft > 0, 'về thuyền kịp trước khi hết ca 90 giây')

  const offered = reading(await page.getByRole('button', { name: /Bán hết/ }).innerText())
  assert.equal(offered, offeredAtSea, 'giá ở chợ bằng giá ghi trên túi')
  await press(session, /Bán hết/)
  const sold = await diver.read()
  assert.equal(sold.money, offered, 'tiền nhận bằng tiền ghi trên nút')
  assert.equal(sold.bag.length, 0)
  await shot(session, 'ngay-dau-2-da-ban')

  const affordable = page.locator('.shop button:enabled').first()
  const price = reading(await affordable.innerText())
  await affordable.tap()
  const bought = await diver.read()
  assert.ok(price > 0 && price <= offered)
  assert.equal(bought.money, offered - price, 'trừ đúng giá ghi trên nút')
  assert.equal(bought.upgrades.length, 1, 'mua đúng một món')
  await shot(session, 'ngay-dau-3-da-mua')

  await enterSea(session, /Ngày mới/)
  const next = await diver.read()
  assert.equal(next.day, 2)
  assert.equal(next.money, offered - price, 'sang ngày tiền giữ nguyên')
  assert.deepEqual(next.upgrades, bought.upgrades, 'món đã mua còn nguyên')
  assert.equal(next.bag.length, 0)
  assert.ok(next.shiftLeft > SHIFT_SEC - 2 && next.shiftLeft <= SHIFT_SEC, 'ngày hai cũng lặn 90 giây')
  assert.equal(next.creatures.filter((c: any) => c.state === 'idle').length, start.creatures.length, 'sinh vật đầy lại')
  assert.deepEqual(errors, [])
})
