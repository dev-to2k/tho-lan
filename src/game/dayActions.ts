// Những gì người chơi làm được trên bến. Engine gọi interact, giao diện gọi phần còn lại.
import { newDay, pause, resume, save } from './actions.ts'
import { getDay, leaveShore, settleJob, setPanel, startMorning, takeJob, todayPlan, type Panel, type SpotId } from './day.ts'
import { getState, setState } from './store.ts'
import { signal } from '../story/director.ts'

function openPanel(panel: Panel) {
  setPanel(panel)
  pause()
}

export function closePanel() {
  setPanel(null)
  resume()
}

const openMarket = () => setState({ phase: 'market', prompt: null, action: null })

function readBoard() {
  if (!getDay().job) signal('job_offer', todayPlan().id)
  openPanel('job')
}

function atScale() {
  const { part, job, settled } = getDay()
  if (part === 'morning') return readBoard()
  if (job && !settled) return openPanel('weigh')
  openMarket()
}

function goToSea(spot: SpotId) {
  const { part } = getDay()
  const isWay = spot === (todayPlan().go === 'boat' ? 'boat' : 'beach')
  if (part === 'morning' && isWay) leaveShore()
}

const USE: Record<SpotId, () => void> = {
  scale: atScale,
  board: readBoard,
  shop: openMarket,
  tu: () => signal('talk', 'npc_tu'),
  boat: () => goToSea('boat'),
  beach: () => goToSea('beach'),
  father_boat: () => signal('talk', 'father_boat'),
  home: () => {
    if (getDay().part === 'evening') openPanel('sleep')
  },
}

/** Bấm hành động khi đang đứng ở một chỗ. */
export const interact = (spot: SpotId) => USE[spot]()

/** Lời nhắc ở chỗ đang đứng, null khi lúc này không làm gì được ở đó. */
export function spotLabel(spot: SpotId): string | null {
  const { part, job, settled } = getDay()
  const isMorning = part === 'morning'
  const byBoat = todayPlan().go === 'boat'
  const labels: Record<SpotId, string | null> = {
    scale: isMorning ? 'nói chuyện với chị Ba Ngân' : 'cân hàng',
    board: 'xem việc hôm nay',
    shop: 'vào tiệm đồ nghề',
    tu: null,
    boat: isMorning && byBoat ? 'lên thuyền ra khơi' : null,
    beach: isMorning && !byBoat ? 'lội xuống nước' : null,
    father_boat: null,
    home: isMorning ? null : 'về nhà ngủ',
  }
  if (spot === 'scale' && !isMorning && settled && job && getState().bag.length === 0) return 'vào vựa'
  return labels[spot]
}

export function acceptJob() {
  takeJob()
  closePanel()
}

/** Trả thưởng việc rồi mở màn cân bán. */
export function weighIn() {
  const { job } = getDay()
  const reward = settleJob()
  setPanel(null)
  openMarket()
  save()
  if (reward > 0) signal('job_done', job)
  return reward
}

/** Rời vựa quay ra bến. */
export function backToShore() {
  setState({ phase: 'shore' })
  save()
}

/** Ngủ tới sáng. Hàng chưa bán vẫn còn trong túi. */
export function sleep() {
  setPanel(null)
  newDay()
  startMorning()
}

/** Bỏ qua phần đi bộ: nhận việc và ra khơi luôn. */
export function skipToSea() {
  if (getDay().part !== 'morning') return
  takeJob()
  setPanel(null)
  leaveShore()
}

