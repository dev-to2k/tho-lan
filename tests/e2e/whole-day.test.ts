// Chơi như người mới: từ màn đầu, chỉ làm theo dòng việc kế, hết ngày 1 rồi theo thuyền ra bắt con tôm đầu tiên.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { findPath } from '../../src/world/shore/findPath.ts'
import layout from '../../src/world/shore/layout.json' with { type: 'json' }
import { closeAll, openGame, type ProfileName } from './browser.ts'
import { createDiver, press, type Vec } from './diver.ts'

after(closeAll)

type Point = [number, number]
type Spot = keyof typeof layout.spots

const TICK_SEC = 0.1
const STUCK_TICKS = 30
/** Chỗ lội xuống ở bãi cạn (wade.ts), cũng là chỗ lội lên */
const BEACH: Vec = { x: 0.8, y: 0, z: 2.2 }
/** Dòng việc kế bảo đi đâu */
const PLACES: [RegExp, Spot][] = [
  [/giỏ cá|lên cân/, 'scale'],
  [/bảng/, 'board'],
  [/bãi cạn/, 'beach'],
  [/thuyền ông Tư/, 'boat'],
  [/Mua/, 'shop'],
  [/Về nhà/, 'home'],
]
const PANEL_BUTTONS = [/Nhận việc/, /Bấm để bỏ qua/, /Nhận hết/, /Mua$/m, /Ra bến/, /Ngủ tới sáng/, /Đã nhận/]

async function playToFirstLobster(profile: ProfileName) {
  const session = await openGame(profile, { day: true, story: true })
  const { page, errors } = session
  const visited: string[] = []

  const look = () =>
    page.evaluate(() => {
      const { game, getState } = (window as any).__qa
      const text = (selector: string) => document.querySelector<HTMLElement>(selector)?.innerText ?? ''
      const { phase, day, money } = getState()
      const body = game.shore ?? game.player
      return {
        phase, day, money, yaw: body.yaw, at: [body.position.x, body.position.z],
        next: text('.next-step strong'), isTalking: text('.scene-line p') !== '', panel: text('.day-panel'),
        isNight: document.querySelector('.night') !== null,
        saved: JSON.parse(localStorage.getItem('tho-lan.day') ?? '{}'),
      }
    })
  const tick = (seconds = TICK_SEC) => page.evaluate((time: number) => (window as any).__clock.step(time, 1 / 30), seconds)

  /** Đọc thoại và bấm bảng tới khi lại đi được */
  async function answer() {
    for (let i = 0, calm = 0; i < 120; i++) {
      const now = await look()
      const isBusy = now.isTalking || now.isNight || now.panel !== '' || now.phase === 'paused'
      calm = isBusy ? 0 : calm + 1
      if (calm === 3) return
      if (now.isTalking) await press(session, /^(Tiếp|Xong)$/)
      else if (now.isNight) await page.locator('.night').click({ force: true }).catch(() => {})
      else if (now.panel) {
        const label = PANEL_BUTTONS.find((pattern) => now.panel.split('\n').some((line: string) => pattern.test(line.trim())))
        assert.ok(label, `bảng không có nút nào quen: ${now.panel}`)
        await press(session, label)
      }
      await page.waitForTimeout(120)
    }
    throw new Error('mắc ở thoại hoặc bảng')
  }

  await press(session, 'Bắt đầu')
  await page.waitForFunction(() => (window as any).__qa.game.shore)
  const diver = await createDiver(session)

  async function walkTo(spot: Spot) {
    const goal = layout.spots[spot] as Point
    const path = [...(findPath((await look()).at as Point, goal) ?? []), goal]
    for (const point of path) {
      const near = point === goal ? 0.9 : 0.5
      let best = Infinity
      let stuck = 0
      while (true) {
        const { at, yaw, isTalking, panel } = await look()
        if (isTalking || panel) {
          await diver.releaseAll()
          await answer()
        }
        const [dx, dz] = [point[0] - at[0], point[1] - at[1]]
        const away = Math.hypot(dx, dz)
        if (away < near) break
        stuck = away < best - 0.02 ? 0 : stuck + 1
        best = Math.min(best, away)
        assert.ok(stuck < STUCK_TICKS, `đi tới ${spot} thì vướng ở (${at.map((value: number) => value.toFixed(1))})`)
        const turn = Math.atan2(-dx, -dz) - yaw
        await diver.look(-Math.atan2(Math.sin(turn), Math.cos(turn)), 0)
        await diver.hold('forward', true)
        await tick()
      }
    }
    await diver.releaseAll()
    await tick(0.3)
    await answer()
  }

  /** Bãi cạn không có thuyền: nổi lên gần chỗ lội xuống rồi giữ nút */
  async function wadeAshore() {
    await diver.goUp()
    await diver.swimTo(BEACH, { near: 3 })
    await diver.goUp()
    await diver.grab(1)
  }

  async function dive({ go, main: { species, count } }: { go: 'wade' | 'boat'; main: { species: string; count: number } }) {
    // lời nhắc dưới nước tự bấm qua, như người chơi bấm Tiếp
    const talk = await page.evaluate(() =>
      window.setInterval(() => document.querySelector<HTMLElement>('.scene-overlay .scene-actions button')?.click(), 300))
    await page.waitForFunction((name: string) => (window as any).__qa.game.world.creatures.some((creature: any) => creature.species === name), species)
    await tick(1)
    const { creatures, position } = await diver.read()
    const away = (creature: any) => Math.hypot(creature.position.x - position.x, creature.position.z - position.z)
    const prey = creatures.filter((creature: any) => creature.species === species).sort((a: any, b: any) => away(a) - away(b))
    for (const { index } of prey.slice(0, count + 2)) {
      if ((await diver.read()).bag.length >= count) break
      await (species === 'top_shell' ? diver.pickShell(index) : diver.lureLobster(index))
    }
    assert.ok((await diver.read()).bag.length >= count, `bắt đủ ${count} ${species}`)
    await (go === 'wade' ? wadeAshore() : diver.board())
    await diver.releaseAll()
    await page.evaluate((id: number) => clearInterval(id), talk)
  }

  async function ride(isBack: boolean) {
    for (let time = 0; (await look()).phase === 'voyage'; time += 0.5) {
      assert.ok(time < 30, 'ngồi thuyền quá 30 giây')
      assert.match(await page.locator('.ui').innerText(), /Tôm hùm xanh/, 'trên thuyền vẫn thấy việc hôm nay')
      await tick(0.5)
    }
    visited.push(isBack ? 'về bến' : 'ra rạn')
  }

  await answer()
  for (let turn = 0; turn < 40 && !visited.includes('về bến'); turn++) {
    const now = await look()
    if (now.phase === 'voyage') await ride(now.saved.isBack)
    else if (now.phase === 'surface' || now.phase === 'diving') await dive(now.saved.plan)
    else {
      const place = PLACES.find(([pattern]) => pattern.test(now.next))?.[1]
      assert.ok(place, `không hiểu việc kế "${now.next}" lúc ${now.phase}`)
      await walkTo(place)
      await diver.hold('grab', true)
      await tick(0.2)
      await diver.hold('grab', false)
      await tick()
      await answer()
      visited.push(place)
    }
    await page.waitForFunction(() => (window as any).__qa.getState().phase !== 'shore' || (window as any).__qa.game.shore)
  }
  return { visited, errors, end: await look() }
}

for (const [name, profile] of [['điện thoại', 'phone'], ['máy tính', 'desktop']] as const)
  test(`${name}: làm theo việc kế thì qua được ngày 1, sang ngày 2 bắt con tôm đầu tiên`, async () => {
    const { visited, errors, end } = await playToFirstLobster(profile)
    assert.deepEqual(visited, [
      'scale', 'board', 'beach', 'scale', 'shop',
      'board', 'beach', 'scale', 'shop', 'home',
      'board', 'boat', 'ra rạn', 'về bến',
    ])
    assert.equal(end.day, 2)
    assert.ok(end.money > 0, 'mua đồ xong vẫn còn tiền')
    assert.deepEqual(errors, [])
  })
