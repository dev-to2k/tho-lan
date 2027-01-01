// Vòng chính: lặn, dụ tôm, bắt, lên thuyền, bán, mua chân vịt, lặn lại.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, PROFILES, shot, type ProfileName } from './browser.ts'
import { createDiver, enterSea, press } from './diver.ts'

after(closeAll)

const reading = (text: string) => Number(text.replace(/\D/g, ''))

for (const profile of Object.keys(PROFILES) as ProfileName[]) {
  test(`trọn vòng lặn, bắt, bán: ${profile}`, async () => {
    const session = await openGame(profile)
    const { page, errors } = session
    const diver = await createDiver(session)
    await shot(session, '1-mo-dau')
    await enterSea(session, 'Bắt đầu')

    const shells = (await diver.read()).creatures.filter((c: any) => c.species === 'top_shell')
    for (const shell of shells.slice(0, 2)) await diver.pickShell(shell.index)
    assert.equal((await diver.read()).bag.length, 2, 'nhặt 2 con ốc')
    await shot(session, '2-nhat-oc')

    const lobster = (await diver.read()).creatures.find((c: any) => c.species === 'green_lobster')
    await diver.lureLobster(lobster.index)
    const caught = (await diver.read()).bag.at(-1)
    await shot(session, '3-bat-tom')
    assert.equal(caught.species, 'green_lobster')
    assert.equal(caught.damaged, false, 'dụ đúng cách thì tôm nguyên râu')

    await diver.board()
    assert.equal((await diver.read()).phase, 'market', 'giữ nút cạnh thuyền thì lên bờ')
    await shot(session, '4-cho')
    const sell = page.getByRole('button', { name: /Bán hết/ })
    const offered = reading(await sell.innerText())
    await press(session, /Bán hết/)
    assert.equal((await diver.read()).money, offered, 'tiền nhận bằng tiền ghi trên nút')
    await shot(session, '5-da-ban')

    await enterSea(session, /Ngày mới/)
    const next = await diver.read()
    assert.equal(next.day, 2)
    assert.equal(next.bag.length, 0)
    assert.equal(next.creatures.filter((c: any) => c.state === 'idle').length, 15, 'sinh vật đầy lại')
    assert.deepEqual(errors, [])
  })
}
