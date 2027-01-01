// Lệnh game mà mọi đội dùng: một vòng bắt rồi bán, và báo lỗi cho rõ khi gọi sai.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { ROOT } from './browser.ts'

function game(...words: string[]) {
  return new Promise<any>((done) => {
    execFile(process.execPath, [join(ROOT, 'tools/game.ts'), ...words], (_, output) => done(JSON.parse(output)))
  })
}
after(() => game('close'))

test('lệnh game: xuống rạn, bắt tôm, bán', async () => {
  assert.equal((await game('go', 'reef')).phase, 'diving')
  const { caught, bag } = await game('catch', 'den', '1')
  assert.equal(caught, true)
  assert.equal(bag.length, 1)
  const { earned, money } = await game('sell')
  assert.ok(earned > 0)
  assert.equal(money, earned)
  assert.deepEqual(await game('errors'), { errors: [], missing: [] })
})

test('lệnh game: gọi sai thì nói thiếu gì', async () => {
  assert.match((await game('go', 'moon')).error, /reef, bay, wall/)
  assert.match((await game('catch', 'den', '99')).error, /không có den 99/)
})
