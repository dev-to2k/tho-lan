import { createRoot } from 'react-dom/client'
import { onLoadingProgress } from './engine/assets'
import { Game } from './engine/game'
import { loadSettings } from './game/actions'
import { getState, setState } from './game/store'
import type { Quality } from './game/types'
import { attachInput } from './input/input'
import { installQa } from './qa'
import { report, reportError, watchGame } from './so-lieu'
import { startStory } from './story/director'
import { GameUI } from './ui/GameUI'
import { setLoadingProgress } from './ui/uiState'

declare global {
  interface Window {
    /** Có sẵn trong index.html */
    showBootError(error?: unknown): void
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

/** Chỉ trang thật có chỗ nhận số liệu; bản artifact và lúc dev thì không gửi */
const reports = import.meta.env.MODE === 'site'

async function boot() {
  if (reports) watchGame()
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
  if (reports) report('mo_game', Math.round(performance.now()))
}

boot().catch((error) => {
  console.error(error)
  if (reports) reportError(error)
  window.showBootError(error)
})
