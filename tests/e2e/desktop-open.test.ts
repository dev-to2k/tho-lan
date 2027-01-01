// Máy tính tải bộ file riêng (assets, không phải assets-phone): mở được màn đầu và xuống được nước.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame } from './browser.ts'
import { createDiver, enterSea } from './diver.ts'

after(closeAll)

test('máy tính mức đẹp: mở trang, xuống nước, không báo lỗi', async () => {
  const session = await openGame('desktop', { quality: 'high' })
  await enterSea(session, 'Bắt đầu')
  const diver = await createDiver(session)
  const { phase } = await diver.read()
  assert.ok(phase === 'surface' || phase === 'diving', `đang ở ${phase}`)
  assert.ok(await session.page.locator('#boot-error').isHidden())
  assert.deepEqual(session.errors, [])
  assert.deepEqual(session.missing, [])
})
