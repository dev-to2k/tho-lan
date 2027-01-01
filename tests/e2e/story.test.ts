// Cảnh truyện mở màn: hiện đúng một lần, dừng game trong lúc đọc, đọc hết hay bỏ qua thì lặn tiếp được.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, type ProfileName, type Session } from './browser.ts'
import { press } from './diver.ts'

after(closeAll)

const phaseIs = ({ page }: Session, phase: string) =>
  page.waitForFunction((wanted: string) => (window as any).__qa.getState().phase === wanted, phase)

async function startNewGame(profile: ProfileName, realMouse = false) {
  const session = await openGame(profile, { story: true, realMouse })
  await press(session, 'Bắt đầu')
  await session.page.locator('.scene-overlay').waitFor()
  await phaseIs(session, 'paused')
  return session
}

for (const profile of ['desktop', 'phone'] as const) {
  test(`${profile}: đọc hết cảnh mở màn rồi lặn`, async () => {
    const session = await startNewGame(profile, true)
    const lines = new Set<string>()
    while (await session.page.locator('.scene-overlay').count()) {
      lines.add(await session.page.locator('.scene-line p').innerText())
      await press(session, /^(Tiếp|Xong)$/)
    }
    assert.ok(lines.size > 1, 'cảnh mở màn phải có nhiều câu')
    await phaseIs(session, 'surface')
    // bài duy nhất dùng khóa chuột thật, các bài khác dùng bản giả trong browser.ts
    if (profile === 'desktop') await session.page.waitForFunction(() => document.pointerLockElement !== null)
    assert.deepEqual(session.errors, [])
    await session.context.close()
  })

  test(`${profile}: bỏ qua các cảnh mở màn là lặn luôn, bản lưu nhớ đã xem`, async () => {
    const session = await startNewGame(profile)
    // mở màn gồm vài cảnh nối nhau: cái cân, nhận việc, xuống bãi
    while (await session.page.locator('.scene-overlay').count()) await press(session, 'Bỏ qua')
    await phaseIs(session, 'surface')
    const seen = await session.page.evaluate(() => JSON.parse(localStorage.getItem('tho-lan.story')!).seen)
    assert.ok(seen.includes('open_scale'))
    await session.context.close()
  })
}
