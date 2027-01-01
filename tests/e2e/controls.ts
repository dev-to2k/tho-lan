// Tay người chơi: chỉ dùng phím, chuột hoặc ngón tay như người thật, không đặt trạng thái game.
import type { Session } from './browser.ts'

export type Hold = 'forward' | 'sneak' | 'sprint' | 'up' | 'down' | 'grab'

export interface Controls {
  hold(action: Hold, on: boolean): Promise<void>
  poke(): Promise<void>
  /** xoay góc nhìn, radian; dương là sang phải và lên trên */
  look(right: number, up: number): Promise<void>
  releaseAll(): Promise<void>
}

// Phải khớp LOOK_SPEED trong player.ts và TOUCH_LOOK_SCALE trong input.ts
const RADIANS_PER_PIXEL = 0.0022
const TOUCH_SCALE = 1.6

const KEYS = { forward: 'KeyW', sprint: 'ShiftLeft', up: 'Space', down: 'KeyC', grab: 'KeyE' }

function keyboardAndMouse({ page }: Session): Controls {
  const held = new Set<Hold>()
  const press = (action: Hold, on: boolean) => {
    if (action === 'sneak') return on ? page.mouse.down({ button: 'right' }) : page.mouse.up({ button: 'right' })
    return on ? page.keyboard.down(KEYS[action]) : page.keyboard.up(KEYS[action])
  }
  const hold = async (action: Hold, on: boolean) => {
    if (held.has(action) === on) return
    if (on) held.add(action)
    else held.delete(action)
    await press(action, on)
  }
  return {
    hold,
    poke: () => page.keyboard.press('KeyQ'),
    async look(right, up) {
      const limit = (value: number) => Math.max(-170, Math.min(170, value))
      const dx = limit(right / RADIANS_PER_PIXEL)
      const dy = limit(-up / RADIANS_PER_PIXEL)
      // chuột đang khóa thì con trỏ đứng yên, game chỉ nhận quãng dời
      await page.evaluate(([movementX, movementY]: number[]) => {
        const init = { pointerType: 'mouse', bubbles: true, movementX, movementY }
        document.pointerLockElement?.dispatchEvent(new PointerEvent('pointermove', init))
      }, [dx, dy])
    },
    async releaseAll() {
      for (const action of [...held]) await hold(action, false)
    },
  }
}

interface Point {
  x: number
  y: number
  id: number
}

const BUTTONS: Partial<Record<Hold, string>> = { up: '.pad-up', down: '.pad-down', sprint: '.pad-sprint', grab: '.pad-action' }

async function fingers({ page, context }: Session): Promise<Controls> {
  const cdp = await context.newCDPSession(page)
  const { width, height } = page.viewportSize()
  const touches = new Map<string, Point>()
  const ids: Record<string, number> = { stick: 1, look: 2, up: 3, down: 4, sprint: 5, grab: 6 }
  const send = (type: string, points = [...touches.values()]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const put = async (name: string, x: number, y: number) => {
    const isNew = !touches.has(name)
    touches.set(name, { x, y, id: ids[name] })
    await send(isNew ? 'touchStart' : 'touchMove')
  }
  const lift = async (name: string) => {
    const point = touches.get(name)
    if (!point) return
    touches.delete(name)
    await send('touchEnd', [point])
  }
  const held = new Set<Hold>()
  const origin = { x: width * 0.2, y: height * 0.6 }
  // đẩy hết cần là bơi thường, đẩy dưới nửa là bơi nhẹ
  const updateStick = async () => {
    if (!held.has('forward')) return lift('stick')
    if (!touches.has('stick')) await put('stick', origin.x, origin.y)
    await put('stick', origin.x, origin.y - (held.has('sneak') ? 25 : 56))
  }
  const hold = async (action: Hold, on: boolean) => {
    if (held.has(action) === on) return
    if (on) held.add(action)
    else held.delete(action)
    if (action === 'forward' || action === 'sneak') return updateStick()
    if (!on) return lift(action)
    const box = await page.locator(BUTTONS[action]!).boundingBox()
    await put(action, box.x + box.width / 2, box.y + box.height / 2)
  }
  return {
    hold,
    async poke() {
      await hold('grab', true)
      await hold('grab', false)
    },
    async look(right, up) {
      const scale = RADIANS_PER_PIXEL * TOUCH_SCALE
      const limit = (value: number, most: number) => Math.max(-most, Math.min(most, value))
      const x = width * 0.62
      const y = height * 0.45
      await put('look', x, y)
      await put('look', x + limit(right / scale, 150), y + limit(-up / scale, 120))
      await lift('look')
    },
    async releaseAll() {
      for (const action of [...held]) await hold(action, false)
      await lift('look')
    },
  }
}

export function createControls(session: Session): Controls | Promise<Controls> {
  return session.profile === 'phone' ? fingers(session) : keyboardAndMouse(session)
}
