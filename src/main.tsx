import { createRoot } from 'react-dom/client'
import { onLoadingProgress } from './engine/assets'
import { Game } from './engine/game'
import { loadSettings } from './game/actions'
import { getState, setState } from './game/store'
import type { Quality } from './game/types'
import { attachInput } from './input/input'
import { installQa } from './qa'
import { startStory } from './story/director'
import { GameUI } from './ui/GameUI'
import { setLoadingProgress } from './ui/uiState'

declare global {
  interface Window {
    /** Có sẵn trong index.html */
    showBootError(): void
  }
}

const params = new URLSearchParams(location.search)

/** Lần đầu chưa có lựa chọn: điện thoại chạy low, máy tính chạy high */
function pickQuality(): Quality {
  const forced = params.get('quality')
  if (forced === 'low' || forced === 'medium' || forced === 'high') return forced
  if (loadSettings()) return getState().quality
  return window.matchMedia('(pointer: coarse)').matches ? 'low' : 'high'
}

async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
  setState({ quality: pickQuality() })
  createRoot(document.querySelector('#ui')!).render(<GameUI />)
  onLoadingProgress(setLoadingProgress)
  const game = await Game.create(canvas, getState().quality, 'zone_reef')
  attachInput(canvas)
  // Trang thật dựng bằng `npm run build -- --mode site` thì không có cửa kiểm thử
  const allowsQa = import.meta.env.MODE !== 'site'
  if (allowsQa && (params.has('qa') || location.hash === '#qa')) installQa(game)
  setState({ phase: 'title' })
  startStory(game)
}

boot().catch((error) => {
  console.error(error)
  window.showBootError()
})
