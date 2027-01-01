// Hai vùng sâu: Vịnh Sương bắt cua từ sau lưng, Vách Hòn Mây dụ tôm rồi về thuyền. Đổi vùng mãi không đầy bộ nhớ.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { closeAll, openGame, PROFILES, storyDone, type ProfileName, type Session } from './browser.ts'
import { createDiver, enterSea, type Diver } from './diver.ts'

after(closeAll)

// Con vật rải ngẫu nhiên: cố định để lần nào cũng gặp cùng một cảnh.
const SAME_RANDOM = `{ let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 }`
const DEVICES = Object.keys(PROFILES) as ProfileName[]

/** Đặt thẳng tới gần con vật cho nhanh, từ đó trở đi dùng tay người chơi. ahead dương là trước mặt nó. */
async function placeBy({ page }: Session, diver: Diver, index: number, ahead: number, above: number) {
  const { home, yaw } = (await diver.read()).creatures[index]
  await page.evaluate(([x, y, z]: number[]) => (window as any).__qa.place(x, y, z, 0, 0, false), [
    home.x + Math.sin(yaw) * ahead, home.y + above, home.z + Math.cos(yaw) * ahead,
  ])
  await diver.aimAt(home)
}

/** Ván thường chưa có nút ra Vách nên đổi vùng qua cửa kiểm thử, rồi chờ cảnh và con vật mới dựng xong. */
async function diveIn({ page, profile }: Session, zone: string, day: number) {
  // vào chợ thì game nhả chuột, phải xong việc đó rồi mới xuống nước, không thì game tưởng bấm Esc
  await page.evaluate(() => (window as any).__qa.setState({ phase: 'market', bag: [] }))
  await storyDone(page)
  await page.evaluate(([id, next]: [string, number]) => {
    const { game, setState } = (window as any).__qa
    Object.assign(window, { __before: game.world.creatures })
    // que để dụ tôm, vì ván mới lặn tay không
    setState({ zone: id, day: next, phase: 'surface', upgrades: ['mask_old', 'bag_net', 'tool_lure'] })
  }, [zone, day])
  await page.waitForFunction((id: string) => {
    const { world, hunt } = (window as any).__qa.game
    const { creatures } = world
    return world.zone === id && hunt.world === world && creatures.length > 0 && creatures !== (window as any).__before
  }, zone)
  await storyDone(page)
  // bấm vào biển để game giữ lại chuột
  if (profile === 'desktop') await page.mouse.click(640, 360)
}

for (const profile of DEVICES) {
  test(`Vịnh Sương bắt cua, rồi Vách Hòn Mây dụ tôm: ${profile}`, async () => {
    const session = await openGame(profile, { initScript: SAME_RANDOM })
    const diver = await createDiver(session)
    await enterSea(session, /Vịnh Sương/)
    assert.equal((await diver.read()).zone, 'zone_fjord')

    await placeBy(session, diver, 0, 0.8, 0.5)
    const before = await diver.read()
    await diver.grab(1.9)
    const pinched = await diver.read()
    assert.equal(pinched.bag.length, 0, 'bắt từ phía trước thì không được cua')
    assert.equal(pinched.creatures[0].state, 'flee', 'cua kẹp xong thì chạy')
    assert.ok(before.oxygen - pinched.oxygen >= 8, `bị kẹp mất 8 giây hơi, đo được ${before.oxygen - pinched.oxygen}`)

    // chờ nó hết sợ, bò về chỗ cũ
    for (let i = 0; i < 20 && (await diver.read()).creatures[0].state !== 'idle'; i++) await diver.wait(1)
    await placeBy(session, diver, 0, -0.8, 0.5)
    // sau lưng cua có thể là đá, đặt vào đó thì bị đẩy ra xa: bơi sát lại như người chơi
    const { home, yaw } = (await diver.read()).creatures[0]
    await diver.swimTo({ x: home.x - Math.sin(yaw) * 0.4, y: home.y + 0.6, z: home.z - Math.cos(yaw) * 0.4 }, { sneak: true, timeout: 15 })
    await diver.aimAt(home)
    await diver.grab(1.9)
    const caught = await diver.read()
    assert.deepEqual(caught.bag.map((item: any) => item.species), ['king_crab'], 'bắt từ sau lưng thì được cua')
    assert.equal(caught.phase, 'diving', 'còn được ngắm cua một lúc')

    // ngắm cua, đọc câu kết rồi mới hết cảnh
    for (let i = 0; i < 12 && (await diver.read()).phase === 'diving'; i++) await diver.wait(1)
    const ended = await diver.read()
    assert.equal(ended.phase, 'title', 'bắt xong cảnh thử thì về màn hình chính')
    assert.deepEqual([ended.zone, ended.bag.length, ended.money], ['zone_reef', 0, before.money], 'cảnh thử không để lại gì')

    await enterSea(session, 'Bắt đầu')
    await diveIn(session, 'zone_wall', 2)

    // tôm dụ ra bò 0,8 m theo hướng cửa hang: đo nền ở đó cao hơn hang bao nhiêu
    const rises: number[] = await session.page.evaluate(() => {
      const { creatures, site } = (window as any).__qa.game.world
      return creatures.map(({ prey: { home, yaw } }: any) => site.height(home.x + Math.sin(yaw) * 0.8, home.z + Math.cos(yaw) * 0.8) - home.y)
    })
    assert.ok(Math.max(...rises) < 0.6, `hang quay cửa vào đá thì không với tới tôm, nền trước cửa, mét: ${rises.map((rise) => rise.toFixed(2))}`)

    const { creatures } = await diver.read()
    const open = creatures.findIndex(({ species }: any, i: number) => species === 'green_lobster' && Math.abs(rises[i]) < 0.3)
    await placeBy(session, diver, open, 1, 1)
    await diver.wait(1)
    await diver.pokeAndGrab(open)
    const { bag, zone } = await diver.read()
    assert.equal(zone, 'zone_wall')
    assert.deepEqual(bag.map(({ species, damaged }: any) => [species, damaged]), [['green_lobster', false]], 'tôm nguyên râu')

    await diver.board()
    const ashore = await diver.read()
    assert.equal(ashore.phase, 'market', 'nổi cạnh thuyền, giữ nút thì lên bờ')
    assert.equal(ashore.bag.length, 1, 'tôm còn trong túi')
    assert.deepEqual(session.errors, [])
  })
}

/** Vẽ ở cùng một chỗ dưới nước, hai lần vì khung đầu còn dùng vùng nhìn cũ, rồi đếm ảnh trong bộ nhớ. */
const drawAndCount = ({ page }: Session): Promise<number> =>
  page.evaluate(() => {
    const { game, place, setState, stats } = (window as any).__qa
    // trình duyệt nhả chuột là game tạm dừng, mà đang dừng thì game vẽ thưa
    setState({ phase: 'diving' })
    place(0.8, game.world.zone === 'zone_fjord' ? -14.5 : -2, 2.2, Math.PI, -0.3)
    for (let i = 0; i < 2; i++) (window as any).__clock.draw()
    game.freeze = false
    return stats().textures
  })

/** Hình phụ tải sau khi vào cảnh, nên đếm tới khi ba lần liền không đổi. */
async function countTextures(session: Session) {
  let count = await drawAndCount(session)
  for (let calm = 0, tries = 0; calm < 2 && tries < 30; tries++) {
    await session.page.waitForTimeout(400)
    const next = await drawAndCount(session)
    calm = next === count ? calm + 1 : 0
    count = next
  }
  return count
}

test('đổi vùng, sang ngày nhiều lần thì bộ nhớ ảnh không phình', async (t) => {
  const session = await openGame('desktop', { initScript: SAME_RANDOM, context: { deviceScaleFactor: 0.4 } })
  await enterSea(session, 'Bắt đầu')
  let day = 2
  const visit = async (zone: string) => {
    await diveIn(session, zone, day++)
    return countTextures(session)
  }
  const rounds: number[][] = []
  for (let i = 0; i < 2; i++) rounds.push([await visit('zone_fjord'), await visit('zone_wall'), await visit('zone_reef')])
  const days: number[] = []
  for (let i = 0; i < 3; i++) days.push(await visit('zone_reef'))

  assert.deepEqual(session.errors, [])
  const report = `vịnh, vách, rạn theo từng vòng: ${rounds.join(' | ')}; rồi ba ngày ở rạn: ${days}`
  assert.ok(Math.min(...rounds.flat(), ...days) > 40, `phải vẽ ra cảnh thật. ${report}`)
  // Con vật nằm chỗ khác nhau nên số ảnh nhích vài cái; quên trả ảnh thì mỗi vòng thêm hơn 30, mỗi ngày thêm 8.
  const [first, second] = rounds
  second.forEach((count, i) => assert.ok(count <= first[i] + 8, report))
  assert.ok(days[2] <= days[0] + 8, report)
  t.diagnostic(report)
})
