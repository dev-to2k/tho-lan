import type { InputState } from '../game/types.ts'
import { isPlaying, pause, toggleLight, toggleView } from '../game/actions.ts'
import { getState, subscribe } from '../game/store.ts'
import { pointOnScreen, screenSize } from './landscape.ts'

/** Engine đọc mỗi frame, tự đặt lại lookDX, lookDY về 0 và poke về false. */
export const input: InputState = {
  moveX: 0,
  moveY: 0,
  vertical: 0,
  sprint: false,
  sneak: false,
  poke: false,
  grab: false,
  lookDX: 0,
  lookDY: 0,
}

export type HoldAction = 'up' | 'down' | 'grab' | 'sprint'

const STICK_RADIUS = 56
const TOUCH_LOOK_SCALE = 1.6
/** Chrome thỉnh thoảng báo một cú nhảy rất lớn khi vừa khóa trỏ. */
const MAX_MOUSE_STEP = 180

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyC', 'KeyE', 'KeyF', 'Space',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
])

const keys = new Set<string>()
const held = new Set<HoldAction>()
const stick = { id: -1, startX: 0, startY: 0, x: 0, y: 0 }
const look = { id: -1, x: 0, y: 0 }
let mouseButtons = 0
let canvas: HTMLElement | null = null
let stickElement: HTMLElement | null = null

const anyKey = (...codes: string[]) => codes.some((code) => keys.has(code))
const axis = (positive: boolean, negative: boolean) => Number(positive) - Number(negative)

function sync() {
  const x = stick.x + axis(anyKey('KeyD', 'ArrowRight'), anyKey('KeyA', 'ArrowLeft'))
  const y = stick.y + axis(anyKey('KeyW', 'ArrowUp'), anyKey('KeyS', 'ArrowDown'))
  const length = Math.max(1, Math.hypot(x, y))
  const tilt = Math.hypot(stick.x, stick.y)
  const isGentleStick = tilt > 0 && tilt < 0.5
  input.moveX = x / length
  input.moveY = y / length
  input.vertical = axis(anyKey('Space') || held.has('up'), anyKey('KeyC') || held.has('down'))
  input.sneak = (mouseButtons & 2) !== 0 || isGentleStick
  input.sprint = !input.sneak && (anyKey('ShiftLeft', 'ShiftRight') || held.has('sprint'))
  input.grab = (mouseButtons & 1) !== 0 || anyKey('KeyE') || held.has('grab')
}

function resetAll() {
  keys.clear()
  held.clear()
  mouseButtons = 0
  look.id = -1
  input.poke = false
  input.lookDX = 0
  input.lookDY = 0
  releaseStick()
}

// --- Bàn phím ---

function onKeyDown(event: KeyboardEvent) {
  if (!isPlaying() || event.ctrlKey || event.metaKey || event.altKey) return
  if (GAME_KEYS.has(event.code)) event.preventDefault()
  if (event.repeat) return
  if (event.code === 'KeyP') return pause()
  if (event.code === 'KeyF') toggleLight()
  if (event.code === 'KeyV') toggleView()
  if (event.code === 'KeyQ') input.poke = true
  keys.add(event.code)
  sync()
}

function onKeyUp(event: KeyboardEvent) {
  keys.delete(event.code)
  sync()
}

// --- Khóa trỏ chuột, bị từ chối thì kéo chuột để nhìn ---

const isLocked = () => canvas !== null && document.pointerLockElement === canvas
const isTouch = () => document.documentElement.dataset.input === 'touch'

export async function requestLook() {
  if (!canvas || isLocked() || isTouch()) return
  try {
    await canvas.requestPointerLock()
  } catch {
    // Iframe cấm khóa trỏ: vẫn nhìn được bằng cách kéo chuột.
  }
}

export function releaseLook() {
  if (isLocked()) document.exitPointerLock()
  resetAll()
}

function onLockChange() {
  // Chạm vào màn hình cũng nhả chuột, nhưng khi đó người chơi vẫn đang chơi.
  if (!isLocked() && !isTouch()) pause()
}

function addLook(dx: number, dy: number) {
  input.lookDX += dx
  input.lookDY += dy
}

const clampStep = (value: number) => Math.max(-MAX_MOUSE_STEP, Math.min(MAX_MOUSE_STEP, value))

// --- Cần gạt nổi ---

function drawStick() {
  if (!stickElement) return
  const active = stick.id !== -1
  stickElement.toggleAttribute('data-active', active)
  stickElement.style.left = active ? `${stick.startX}px` : ''
  stickElement.style.top = active ? `${stick.startY}px` : ''
  stickElement.style.setProperty('--x', `${stick.x * STICK_RADIUS}px`)
  stickElement.style.setProperty('--y', `${-stick.y * STICK_RADIUS}px`)
}

/** UI dùng thẳng làm ref của phần tử vẽ cần gạt. */
export function bindStick(element: HTMLElement | null) {
  stickElement = element
}

function startStick(event: PointerEvent) {
  stick.id = event.pointerId
  const { x, y } = pointOnScreen(event)
  stick.startX = x
  stick.startY = y
  drawStick()
}

function moveStick(event: PointerEvent) {
  const { x, y } = pointOnScreen(event)
  const dx = (x - stick.startX) / STICK_RADIUS
  const dy = (y - stick.startY) / STICK_RADIUS
  const length = Math.max(1, Math.hypot(dx, dy))
  stick.x = dx / length
  stick.y = -dy / length
  drawStick()
  sync()
}

function releaseStick() {
  stick.id = -1
  stick.x = 0
  stick.y = 0
  drawStick()
  sync()
}

// --- Con trỏ trên canvas ---

function startLook(event: PointerEvent) {
  look.id = event.pointerId
  const { x, y } = pointOnScreen(event)
  look.x = x
  look.y = y
}

function onPointerDown(event: PointerEvent) {
  if (!isPlaying()) return
  const isLeftSide = pointOnScreen(event).x < screenSize().width * 0.45
  if (isTouch() && isLeftSide && stick.id === -1) startStick(event)
  else if (look.id === -1) startLook(event)
  if (!isLocked()) canvas?.setPointerCapture(event.pointerId)
  requestLook()
}

/** mousedown và mouseup báo đủ từng nút, pointerdown chỉ báo nút đầu tiên. */
function onMouseButton(event: MouseEvent) {
  if (!isPlaying() || isTouch()) return
  mouseButtons = event.buttons
  sync()
}

function onPointerMove(event: PointerEvent) {
  if (!isPlaying()) return
  if (isLocked() && event.pointerType === 'mouse') {
    addLook(clampStep(event.movementX), clampStep(event.movementY))
    return
  }
  if (event.pointerId === stick.id) moveStick(event)
  if (event.pointerId !== look.id) return
  const scale = isTouch() ? TOUCH_LOOK_SCALE : 1
  const { x, y } = pointOnScreen(event)
  addLook((x - look.x) * scale, (y - look.y) * scale)
  look.x = x
  look.y = y
}

function onPointerUp(event: PointerEvent) {
  if (event.pointerId === stick.id) releaseStick()
  if (event.pointerId === look.id) look.id = -1
}

// --- Nút trên màn hình cảm ứng ---

interface PressEvent {
  currentTarget: Element
  pointerId: number
}

function holdHandlers(press: () => void, release: () => void) {
  return {
    onPointerDown: (event: PressEvent) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      press()
      sync()
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
  }
}

const releaseHeld = (action: HoldAction) => () => {
  held.delete(action)
  sync()
}

/** Nút giữ: <button {...holdButton('up')} /> */
export function holdButton(action: HoldAction) {
  return holdHandlers(() => held.add(action), releaseHeld(action))
}

/** Nút hành động duy nhất: chọc que hay bắt tùy `action` engine đặt. */
export function actionButton() {
  const press = () => {
    if (getState().action === 'poke') input.poke = true
    else held.add('grab')
  }
  return holdHandlers(press, releaseHeld('grab'))
}

// --- Lắp vào trang ---

function detectKind(event: PointerEvent) {
  document.documentElement.dataset.input = event.pointerType === 'mouse' ? 'mouse' : 'touch'
  if (isTouch() && isLocked()) document.exitPointerLock()
}

function onHide() {
  if (document.hidden) pause()
}

let pressedElement: EventTarget | null = null

function rememberPress(event: PointerEvent) {
  pressedElement = event.target
}

/** Nút đang giữ bị gỡ khi đổi màn hình thì trình duyệt bắn click vào nút mới nằm dưới ngón tay. */
function blockGhostClick(event: MouseEvent) {
  const isFromPointer = event.detail > 0
  if (!isFromPointer || !(pressedElement instanceof Element) || pressedElement.isConnected) return
  event.stopPropagation()
  event.preventDefault()
}

const preventDefault = (event: Event) => event.preventDefault()

/** Gọi một lần với canvas của engine. Trả về hàm gỡ. */
export function attachInput(target: HTMLElement) {
  const controller = new AbortController()
  const { signal } = controller
  const isCoarse = matchMedia('(hover: none) and (pointer: coarse)').matches
  document.documentElement.dataset.input = isCoarse ? 'touch' : 'mouse'
  canvas = target
  target.style.touchAction = 'none'

  window.addEventListener('keydown', onKeyDown, { signal })
  window.addEventListener('keyup', onKeyUp, { signal })
  window.addEventListener('blur', resetAll, { signal })
  window.addEventListener('pointerdown', detectKind, { signal, capture: true })
  window.addEventListener('pointerdown', rememberPress, { signal, capture: true })
  window.addEventListener('click', blockGhostClick, { signal, capture: true })
  window.addEventListener('mouseup', onMouseButton, { signal })
  document.addEventListener('visibilitychange', onHide, { signal })
  document.addEventListener('pointerlockchange', onLockChange, { signal })
  target.addEventListener('mousedown', onMouseButton, { signal })
  target.addEventListener('pointerdown', onPointerDown, { signal })
  target.addEventListener('pointermove', onPointerMove, { signal })
  target.addEventListener('pointerup', onPointerUp, { signal })
  target.addEventListener('pointercancel', onPointerUp, { signal })
  target.addEventListener('contextmenu', preventDefault, { signal })
  // Safari iOS phóng to trang bằng hai ngón dù đã đặt touch-action.
  document.addEventListener('gesturestart', preventDefault, { signal })

  let wasPlaying = isPlaying()
  let wasOnBoat = getState().phase === 'voyage'
  const unsubscribe = subscribe(() => {
    const playing = isPlaying()
    if (wasPlaying && !playing) releaseLook()
    // Thuyền tới nơi không có cú bấm nào, nhưng chuột do game tự nhả nên trình duyệt cho khóa lại
    if (wasOnBoat && playing) void requestLook()
    wasPlaying = playing
    wasOnBoat = getState().phase === 'voyage'
  })
  return () => {
    controller.abort()
    unsubscribe()
    releaseLook()
    canvas = null
  }
}
