// Lượt lặn đầu tiên của người chơi mới: từ bến lội ra bãi cạn rồi xuống nước.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import layout from '../../src/world/shore/layout.json' with { type: 'json' }
import { closeAll, openGame, step, storyDone, takeClock } from './browser.ts'
import { createDiver, press } from './diver.ts'

after(closeAll)

test('ngày đầu: từ bãi cạn lội xuống, lặn được và nhặt được ốc', async () => {
  const session = await openGame('phone', { day: true })
  const { page, errors } = session
  const onShore = () => page.waitForFunction(() => (window as any).__qa.game.shore && (window as any).__qa.getState().phase === 'shore')
  await press(session, 'Bắt đầu')
  await onShore()

  // tới thẳng lúc đã đặt giỏ và nhận việc
  await page.evaluate(() => {
    const day = JSON.parse(localStorage.getItem('tho-lan.day')!)
    localStorage.setItem('tho-lan.day', JSON.stringify({ ...day, carrying: false, job: day.plan.id }))
  })
  await page.reload()
  await takeClock(page)
  await press(session, /Chơi tiếp|Tiếp tục lặn/)
  await onShore()
  await storyDone(page)
  await page.evaluate(([x, z]: number[]) => {
    const { position } = (window as any).__qa.game.shore
    position.x = x
    position.z = z
  }, layout.spots.beach)
  await step(page, 0.3)
  await storyDone(page)

  const diver = await createDiver(session)
  await diver.grab(0.2)
  await page.waitForFunction(() => ['surface', 'diving'].includes((window as any).__qa.getState().phase))
  // con vật thả lại xong, hoặc game báo hỏng
  await page.waitForFunction(() => {
    const isBroken = !document.querySelector<HTMLElement>('#boot-error')!.hidden
    return isBroken || (window as any).__qa.game.world.creatures.some(({ species }: any) => species === 'top_shell')
  })
  await storyDone(page)
  await step(page, 0.5)
  assert.ok(await page.locator('#boot-error').isHidden(), 'xuống nước mà hiện màn "Game chưa mở được"')

  const { creatures, position } = await diver.read()
  const away = (c: any) => Math.hypot(c.position.x - position.x, c.position.z - position.z)
  const [nest] = creatures.filter((c: any) => c.species === 'top_shell').sort((a: any, b: any) => away(a) - away(b))
  await diver.pickShell(nest.index)
  assert.equal((await diver.read()).bag.length, 1, 'ổ ốc gần nhất nhặt được')
  assert.deepEqual(errors, [])
})
