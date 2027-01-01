import { getState, subscribe } from '../game/store.ts'
import { sayBark } from './director.ts'
import { isAshore } from './place.ts'
import { getView } from './view.ts'

const FIRST_WAIT_MS = 20_000
const NEXT_WAIT_MS = 60_000

let timer: ReturnType<typeof setTimeout> | undefined

function wait(delay: number) {
  clearTimeout(timer)
  if (isAshore()) timer = setTimeout(talk, delay)
}

function talk() {
  if (!getView().scene) sayBark('shore_idle')
  wait(NEXT_WAIT_MS)
}

/** Đứng ở bờ mà không bấm gì thì người ở bến bắt chuyện. */
export function startIdleTalk() {
  let phase = getState().phase
  subscribe(() => {
    if (getState().phase === phase) return
    phase = getState().phase
    wait(FIRST_WAIT_MS)
  })
  if (typeof window === 'undefined') return
  const restart = () => wait(FIRST_WAIT_MS)
  window.addEventListener('pointerdown', restart)
  window.addEventListener('keydown', restart)
}
