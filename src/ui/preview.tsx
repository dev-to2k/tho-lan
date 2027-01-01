import { createRoot } from 'react-dom/client'
import type { CareerCatch, CareerSpecies, ChapterId, GearId } from '../game/career/types.ts'
import type { CatchItem, GameState, Phase } from '../game/types.ts'
import { attachInput, input } from '../input/input.ts'
import { addCatch, startBay } from '../game/actions.ts'
import { getCareer, PLAYABLE_ZONES, setCareer } from '../game/career/career.ts'
import { BUSINESSES, GEAR, initialCareer, rollMarket } from '../game/career/rules.ts'
import { emit, getState, setState } from '../game/store.ts'
import { GameUI } from './GameUI.tsx'
import { setLoadingProgress } from './uiState.ts'

// Trang thử giao diện: ui-preview.html?phase=diving&oxygen=8&caught=1
const params = new URLSearchParams(location.search)
const promptAction = params.has('grab') ? 'grab' : 'poke'
const fakeState: Partial<GameState> = {
  phase: (params.get('phase') ?? 'title') as Phase,
  oxygen: Number(params.get('oxygen') ?? 32),
  money: Number(params.get('money') ?? 640_000),
  depth: 4.6,
  boatBearing: 0.9,
  prompt: params.get('prompt'),
  action: params.get('prompt') ? promptAction : null,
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
// túi đầy ốc nhỏ: danh sách dài nhất có thể gặp (full không kèm số, còn full=1 là bản đầy đủ)
if (params.get('full') === '') while (addCatch('top_shell', 0.2));
setState(fakeState)

/** Bản đầy đủ giả: full=1&chapter=ch4&bag=12&debt=0&biz=2&gear=all&done=ch5&dive=9000000 */
function fakeCareer() {
  const bagSize = Number(params.get('bag') ?? 4)
  const level = Number(params.get('biz') ?? 0)
  const mix: CareerSpecies[] = ['green_lobster', 'ornate_lobster', 'blue_crab', 'king_crab']
  const single = params.get('species') as CareerSpecies | null
  const bag = Array.from({ length: bagSize }, (_, index): CareerCatch => ({
    id: index + 1,
    species: single ?? mix[index % mix.length],
    weightKg: 0.4 + index * 0.13,
    damaged: index % 5 === 2,
  }))
  const fresh = initialCareer()
  setCareer({
    ...fresh,
    active: true,
    chapter: (params.get('chapter') ?? 'ch0') as ChapterId,
    gear: params.has('gear') ? GEAR.map((gear): GearId => gear.id) : fresh.gear,
    biz: Object.fromEntries(BUSINESSES.map(({ id, maxLevel }) => [id, Math.min(level, maxLevel)])) as typeof fresh.biz,
    market: rollMarket(),
    diveRevenue: Number(params.get('dive') ?? 0),
    pastZones: Array(Number(params.get('repeat') ?? 1) - 1).fill('zone_reef'),
    contractsDone: params.has('done') ? [params.get('done') as ChapterId] : [],
    lastPayout: level > 0 ? { amount: 850_000_000, brand: 1.4 } : null,
  })
  // types.ts chung chưa có hai loài mới
  setState({ bag: bag as CatchItem[], debt: Number(params.get('debt') ?? 0), day: Number(params.get('day') ?? 3) })
}
if (params.has('zones')) PLAYABLE_ZONES.push('zone_wall', 'zone_fjord')
if (params.get('full') === '1') fakeCareer()
if (params.has('escaped')) emit({ type: 'escaped', species: 'green_lobster', reason: 'Bơi nhanh quá, giữ chuột phải để áp sát' })
attachInput(document.querySelector('canvas')!)
Object.assign(window, { game: { getState, setState, getCareer, setCareer, input, startBay } })
createRoot(document.getElementById('root')!).render(<GameUI />)
