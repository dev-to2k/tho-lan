import { createRoot } from 'react-dom/client'
import type { GameState, Phase } from '../game/types.ts'
import { attachInput, input } from '../input/input.ts'
import { addCatch, startBay } from '../game/actions.ts'
import { emit, getState, setState } from '../game/store.ts'
import { GameUI } from './GameUI.tsx'
import { setLoadingProgress } from './uiState.ts'

// Trang thử giao diện: ui-preview.html?phase=diving&oxygen=8&caught=1
const params = new URLSearchParams(location.search)
const fakeState: Partial<GameState> = {
  phase: (params.get('phase') ?? 'title') as Phase,
  oxygen: Number(params.get('oxygen') ?? 32),
  money: Number(params.get('money') ?? 640_000),
  depth: 4.6,
  boatBearing: 0.9,
  prompt: params.get('prompt'),
  action: params.get('prompt') ? 'poke' : null,
  alert: params.has('alert') ? Number(params.get('alert')) : null,
  grabProgress: params.has('grab') ? Number(params.get('grab')) : null,
  shiftLeft: Number(params.get('shift') ?? 200),
  saleMult: Number(params.get('sale') ?? 1),
}
setLoadingProgress(0.62)
if (!params.has('empty')) {
  addCatch('green_lobster', 0.82)
  addCatch('top_shell', 0.31)
  addCatch('green_lobster', 0.47, true)
  addCatch('green_lobster', 0.64)
}
// túi đầy ốc nhỏ: danh sách dài nhất có thể gặp
if (params.has('full')) while (addCatch('top_shell', 0.2));
setState(fakeState)
if (params.has('escaped')) emit({ type: 'escaped', species: 'green_lobster', reason: 'Bơi nhanh quá, giữ chuột phải để áp sát' })
attachInput(document.querySelector('canvas')!)
Object.assign(window, { game: { getState, setState, input, startBay } })
createRoot(document.getElementById('root')!).render(<GameUI />)
