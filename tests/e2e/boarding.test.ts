// Nhấc ngón tay khỏi nút Bắt sau khi lên thuyền thì không được bấm trúng nút của màn chợ vừa hiện.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, step } from './browser.ts'
import { enterSea } from './diver.ts'

after(closeAll)

test('giữ nút lên thuyền rồi nhấc tay thì vẫn ở chợ', { todo: 'lỗi đang mở: nhấc tay bấm trúng Ngày mới, chưa kịp bán' }, async () => {
  const session = await openGame('phone')
  const { page, context } = session
  const cdp = await context.newCDPSession(page)
  const touch = (type: string, x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y, id: 1 }] })
  await enterSea(session, 'Bắt đầu')
  // mỗi người đặt ngón tay một chỗ trên nút
  for (const part of [0.15, 0.3, 0.5, 0.7, 0.85]) {
    const box = await page.locator('.pad-action').boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height * part
    await touch('touchStart', x, y)
    await step(page, 1)
    await page.waitForFunction(() => (window as any).__qa.getState().phase === 'market')
    await touch('touchEnd', x, y)
    await page.waitForTimeout(150)
    const phase = await page.evaluate(() => (window as any).__qa.getState().phase)
    assert.equal(phase, 'market', `ngón tay ở ${part * 100}% chiều cao nút`)
    await enterSea(session, /Ngày mới/)
  }
})
