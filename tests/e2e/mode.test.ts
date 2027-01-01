// Mở link là vào bản có bến. Đổi qua lại bản chơi nhanh thì ván của cả hai bản còn nguyên.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, takeClock, type Session } from './browser.ts'
import { press } from './diver.ts'

after(closeAll)

const phaseIs = ({ page }: Session, phase: string) =>
  page.waitForFunction((wanted: string) => (window as any).__qa.getState().phase === wanted, phase)

async function switchMode(session: Session, label: RegExp) {
  await Promise.all([session.page.waitForEvent('load'), press(session, label)])
  await takeClock(session.page)
}

test('mở link là vào ngày đầu ở bến, đổi bản thì ván cũ còn nguyên', async () => {
  const session = await openGame('phone', { day: true })
  const { page } = session
  await press(session, 'Bắt đầu')
  await phaseIs(session, 'shore')

  await page.reload()
  await takeClock(page)
  await page.getByRole('button', { name: /Chơi tiếp|Tiếp tục lặn/ }).waitFor()
  await switchMode(session, /Bản chơi nhanh/)
  assert.ok(page.url().endsWith('#nhanh'), page.url())
  assert.equal(await page.getByRole('button', { name: /Chơi tiếp|Tiếp tục lặn/ }).count(), 0, 'bản nhanh chưa có ván')
  await press(session, 'Bắt đầu')
  await page.waitForFunction(() => ['surface', 'paused'].includes((window as any).__qa.getState().phase))

  const saves = () => page.evaluate(() => ['tho-lan.save', 'tho-lan.full', 'tho-lan.day'].map((key) => localStorage.getItem(key) !== null))
  assert.deepEqual(await saves(), [true, true, true])
  await page.reload()
  await takeClock(page)
  await switchMode(session, /Chơi ngày đầu/)
  await press(session, /Chơi tiếp|Tiếp tục lặn/)
  await phaseIs(session, 'shore')
  assert.deepEqual(await saves(), [true, true, true])
  assert.deepEqual(session.errors, [])
})
