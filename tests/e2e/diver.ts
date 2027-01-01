// Thợ lặn tự lái: nhìn trạng thái qua __qa rồi bấm phím hay chạm như người chơi.
import { step, storyDone, type Session } from './browser.ts'
import { createControls, type Controls } from './controls.ts'

export interface Vec {
  x: number
  y: number
  z: number
}

const TICK_SEC = 0.1
const BOAT = { x: -0.5, y: 0.1, z: 0.8 }
const AIR_TO_GO_UP = 14

export async function createDiver(session: Session) {
  const { page } = session
  const controls: Controls = await createControls(session)

  const read = () =>
    page.evaluate(() => {
      const { game, getState } = (window as any).__qa
      const { position, yaw, pitch, speed, atSurface } = game.player
      const creatures = game.world.creatures.map(({ species, weightKg, prey }: any, index: number) => ({
        index, species, weightKg, state: prey.state, alert: prey.alert, yaw: prey.yaw,
        position: { ...prey.position }, home: { ...prey.home },
      }))
      return { ...getState(), position: { x: position.x, y: position.y, z: position.z }, yaw, pitch, speed, atSurface, creatures }
    })
  const wait = (seconds: number) => step(page, seconds)

  /** Một nhịp xoay đầu về phía một điểm, trả về góc còn lệch. */
  async function aim(target: Vec) {
    const { position, yaw, pitch } = await read()
    const dx = target.x - position.x
    const dy = target.y - position.y
    const dz = target.z - position.z
    const turn = Math.atan2(-dx, -dz) - yaw
    const right = -Math.atan2(Math.sin(turn), Math.cos(turn))
    const up = Math.atan2(dy, Math.hypot(dx, dz)) - pitch
    await controls.look(right, up)
    return Math.hypot(right, up)
  }

  async function aimAt(target: Vec) {
    for (let i = 0; i < 30; i++) {
      if ((await aim(target)) < 0.05) return
      await wait(FRAME)
    }
    throw new Error('Không xoay được góc nhìn về phía mục tiêu')
  }

  /** Bơi tới một điểm. Kẹt đá thì ngoi lên vượt qua. */
  async function swimTo(target: Vec, { near = 0.35, sneak = false, timeout = 60, untilAir = 0 } = {}) {
    let best = Infinity
    let stuck = 0
    for (let time = 0; time < timeout; time += TICK_SEC) {
      const { position, phase, oxygen } = await read()
      const distance = Math.hypot(target.x - position.x, target.y - position.y, target.z - position.z)
      if (distance < near || oxygen < untilAir) {
        await controls.hold('forward', false)
        await controls.hold('up', false)
        await controls.hold('sneak', false)
        return distance < near
      }
      if (phase !== 'diving' && phase !== 'surface') throw new Error(`Đang bơi thì game chuyển sang ${phase}`)
      stuck = distance < best - 0.02 ? 0 : stuck + TICK_SEC
      best = Math.min(best, distance)
      await aim(target)
      await controls.hold('sneak', sneak || distance < 1.2)
      await controls.hold('forward', true)
      await controls.hold('up', stuck > 1.5)
      if (stuck > 4) best = Infinity
      await wait(TICK_SEC)
    }
    const { position } = await read()
    throw new Error(`Bơi ${timeout} giây không tới (${target.x.toFixed(1)}, ${target.y.toFixed(1)}, ${target.z.toFixed(1)}), đang ở (${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)})`)
  }

  async function goUp() {
    await controls.releaseAll()
    await controls.hold('up', true)
    for (let time = 0; time < 30; time += TICK_SEC) {
      await wait(TICK_SEC)
      if ((await read()).atSurface) break
    }
    await controls.hold('up', false)
    await wait(3.5)
  }

  /** Giữ nút bắt cho tới khi có kết quả. */
  async function grab(seconds: number) {
    await controls.hold('grab', true)
    await wait(seconds)
    await controls.hold('grab', false)
    await wait(FRAME)
  }

  async function approach(spot: Vec, sneak: boolean) {
    for (let i = 0; i < 4; i++) {
      if ((await read()).oxygen < 30) await goUp()
      if (await swimTo(spot, { sneak, untilAir: AIR_TO_GO_UP })) return
    }
    throw new Error('Bốn hơi liền vẫn không tới được con mồi')
  }

  async function pickShell(index: number) {
    const shell = (await read()).creatures[index]
    await approach({ x: shell.position.x, y: shell.position.y + 0.8, z: shell.position.z }, false)
    await aimAt(shell.position)
    await grab(0.7)
  }

  /** Nổi trước cửa hang, chếch trên lưng: đủ gần để chọc que, đủ cao để chộp. */
  async function goToDen(index: number) {
    // ngoi lên lấy hơi, cũng là lúc con tôm vừa bị động yên lại
    await goUp()
    const { home, yaw } = (await read()).creatures[index]
    const ahead = (distance: number, height: number) => ({
      x: home.x + Math.sin(yaw) * distance, y: home.y + height, z: home.z + Math.cos(yaw) * distance,
    })
    // tôm nghe được trong 4 m, nên từ 4,5 m phải bơi nhẹ
    await approach(ahead(4.5, 2), false)
    await approach(ahead(1.0, 1.0), true)
    await aimAt(home)
    await wait(1)
  }

  /** Đang ở trước cửa hang: chọc que hai lần cho tôm bò ra rồi chộp lưng. */
  async function pokeAndGrab(index: number) {
    for (let i = 0; i < 2; i++) {
      await aimAt((await read()).creatures[index].position)
      await controls.poke()
      await wait(0.9)
    }
    await wait(0.4)
    await aimAt((await read()).creatures[index].position)
    await grab(0.5)
  }

  async function lureLobster(index: number) {
    await goToDen(index)
    await pokeAndGrab(index)
  }

  async function board() {
    await goUp()
    await swimTo(BOAT, { near: 1.5 })
    await goUp()
    await grab(1)
  }

  return { ...controls, read, wait, aimAt, swimTo, goUp, grab, pickShell, goToDen, pokeAndGrab, lureLobster, board }
}
export type Diver = Awaited<ReturnType<typeof createDiver>>

const FRAME = 1 / 30

/** Điện thoại phải chạm: click chuột sẽ làm game tưởng là máy tính và khóa trỏ. */
export function press({ page, profile }: Session, label: string | RegExp) {
  const button = page.getByRole('button', { name: label })
  return profile === 'phone' ? button.tap() : button.click()
}

/** Bấm nút theo chữ trên nút, chờ con vật rải lại xong. */
export async function enterSea(session: Session, label: string | RegExp) {
  const { page } = session
  await page.evaluate(() => Object.assign(window, { __before: (window as any).__qa.game.world.creatures }))
  await press(session, label)
  await page.waitForFunction(() => (window as any).__qa.game.world.creatures !== (window as any).__before)
  await storyDone(page)
  await holdMouse(session)
  await step(page, 0.5)
}

/**
 * Trình duyệt khóa và nhả chuột theo nhịp riêng. Máy chậm thì cảnh truyện mở màn làm hai việc đó chồng nhau,
 * người chơi thấy game dừng hoặc rê chuột không quay, rồi bấm lại. Ở đây cũng làm vậy tới khi chuột giữ yên.
 */
export async function holdMouse({ page, profile }: Session) {
  if (profile === 'phone') return
  let calm = 0
  for (let tries = 0; tries < 50 && calm < 3; tries++) {
    const { phase, isLocked } = await page.evaluate(() => ({
      phase: (window as any).__qa.getState().phase, isLocked: document.pointerLockElement !== null,
    }))
    const isReady = isLocked && phase !== 'paused'
    calm = isReady ? calm + 1 : 0
    if (!isReady) {
      await page.evaluate(() => {
        if ((window as any).__qa.getState().phase !== 'paused') return document.querySelector('canvas')!.requestPointerLock()
        const resume = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Lặn tiếp')
        resume?.click()
      })
    }
    await page.waitForTimeout(100)
  }
  if (calm < 3) throw new Error('Trình duyệt không giữ được chuột')
}
