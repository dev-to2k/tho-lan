// Những gì người chơi làm được trên bến. Engine gọi interact, giao diện gọi phần còn lại.
import { pause, resume, save } from './actions.ts'
import { endDay, setCareer } from './career/career.ts'
import {
  getDay, leaveShore, planAfternoon, putDownBasket, setPanel, settleJob, startMorning, takeJob, todayPlan, type Panel, type SpotId,
} from './day.ts'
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
  const { job, plan } = getDay()
  if (!job) signal('job_offer', plan.id)
  openPanel('job')
}

/** Giao giỏ cá thuê, chị Ngân chỉ lên bảng việc. */
function deliverBasket() {
  putDownBasket()
  signal('opening', 'board')
  openPanel('job')
}

function atScale() {
  const { carrying, isBack, settled } = getDay()
  if (carrying) return deliverBasket()
  if (!isBack) return readBoard()
  if (!settled) return openPanel('weigh')
  openMarket()
}

function goToSea() {
  const isFirst = todayPlan().id === 'job_day1'
  leaveShore()
  if (isFirst) signal('opening', 'beach')
  if (todayPlan().go === 'boat') signal('voyage', 'zone_reef')
}

const USE: Record<SpotId, () => void> = {
  scale: atScale,
  board: readBoard,
  shop: openMarket,
  tu: () => signal('talk', 'npc_tu'),
  boat: goToSea,
  beach: goToSea,
  father_boat: () => signal('opening', 'father_boat'),
  home: () => {
    openPanel('sleep')
    signal('dinner', todayPlan().id)
  },
}

/** Bấm hành động khi đang đứng ở một chỗ. */
export const interact = (spot: SpotId) => USE[spot]()

function scaleLabel() {
  const { carrying, isBack, settled } = getDay()
  if (carrying) return 'đặt giỏ cá lên cân'
  if (!isBack) return 'nói chuyện với chị Ba Ngân'
  return settled ? 'vào vựa' : 'cân hàng'
}

/** Lời nhắc ở chỗ đang đứng, null khi lúc này không làm gì được ở đó. */
export function spotLabel(spot: SpotId): string | null {
  const { job, isBack, settled, carrying } = getDay()
  if (spot === 'scale') return scaleLabel()
  if (carrying) return null
  const { go } = todayPlan()
  const canLeave = job !== null && !isBack
  const labels: Record<Exclude<SpotId, 'scale'>, string | null> = {
    board: isBack ? null : 'xem bảng việc',
    shop: 'xem kệ đồ nghề',
    tu: null,
    boat: canLeave && go === 'boat' ? 'lên thuyền ra khơi' : null,
    beach: canLeave && go === 'wade' ? 'hít hơi, lặn xuống' : null,
    father_boat: null,
    home: isBack && settled ? 'vào nhà ăn tối' : null,
  }
  return labels[spot]
}

export function acceptJob() {
  takeJob()
  closePanel()
}

/** Trả thưởng rồi mở màn cân bán. */
export function weighIn() {
  const { plan } = getDay()
  const isDone = plan.main.count <= getState().bag.filter((item) => item.species === plan.main.species).length
  settleJob()
  setPanel(null)
  openMarket()
  save()
  if (isDone) signal('job_done', plan.id)
}

/** Rời vựa quay ra bến. */
export function backToShore() {
  planAfternoon()
  setState({ phase: 'shore' })
  save()
}

/** Ngủ tới sáng. Hàng chưa bán thì endDay bán nốt. */
export function sleep() {
  setPanel(null)
  endDay()
  startMorning()
  // bữa đầu giá chợ đứng yên, để hai ổ ốc vừa đủ mua kính
  if (todayPlan().id === 'job_day1') setCareer({ market: {} })
  setState({ phase: 'shore' })
  save()
}

/** Bỏ qua phần đi bộ: nhận việc và ra khơi luôn. */
export function skipToSea() {
  if (getDay().isBack) return
  takeJob()
  setPanel(null)
  goToSea()
}
