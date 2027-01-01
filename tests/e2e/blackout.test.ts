// Cảnh của ngày mới dựng bất đồng bộ: trong lúc chờ, người chơi không được mang hơi cũ sang và ngất lần nữa.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, step, storyDone } from './browser.ts'
import { enterSea, press } from './diver.ts'

after(closeAll)

test('ngất rồi sang ngày mới thì không ngất lại, không mất phí lần hai', async () => {
  const session = await openGame('desktop')
  const { page } = session
  await enterSea(session, 'Bắt đầu')
  for (let round = 1; round <= 8; round++) {
    await page.evaluate(() => {
      const { setState, place } = (window as any).__qa
      // có kính rồi thì mới bị lấy tiền cứu
      setState({ money: 1_000_000, upgrades: ['mask_old'] })
      place(0.8, -3, 12, 0, 0, false)
    })
    await step(page, 51)
    await press(session, 'Lên thuyền')
    await storyDone(page)
    const after = await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Ngày mới'))
      button!.click()
      // chạy ngay trước khi cảnh kịp dựng xong
      ;(window as any).__clock.step(0.5, 1 / 30)
      const { phase, money } = (window as any).__qa.getState()
      return { phase, money }
    })
    // người chơi còn ở chỗ cũ vài khung hình tới khi cảnh dựng xong, nên phase có thể là 'diving'
    assert.notEqual(after.phase, 'blackout', `lượt ${round}`)
    assert.equal(after.money, 800_000, `lượt ${round}`)
    await storyDone(page)
  }
})
