// Những gì người chơi làm được trên bến. Engine gọi interact và arrive, giao diện gọi phần còn lại.
import { pause, resume, save, sellAll } from './actions.ts'
import { endDay } from './career/career.ts'
import {
  getDay, jobResults, leaveShore, putDownBasket, replan, setPanel, settleJob, startMorning, takeJob, todayPlan, type Panel, type SpotId,
} from './day.ts'
import { setState } from './store.ts'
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

function atScale() {
  const { carrying, isBack, settled } = getDay()
  if (carrying) return putDownBasket()
  if (isBack && !settled) return openPanel('weigh')
  signal('talk', 'npc_ngan')
}

function goToSea() {
  const isBoat = todayPlan().go === 'boat'
  leaveShore()
  if (isBoat) signal('voyage', 'zone_reef')
}

const USE: Record<SpotId, () => void> = {
  scale: atScale,
  board: () => openPanel('job'),
  shop: openMarket,
  tu: () => signal('talk', 'npc_tu'),
  may: () => signal('talk', 'npc_may'),
  hai: () => signal('talk', 'npc_hai'),
  boat: goToSea,
  beach: goToSea,
  father_boat: () => {},
  home: () => openPanel('sleep'),
}

/** Bấm hành động khi đang đứng ở một chỗ. */
export const interact = (spot: SpotId) => USE[spot]()

/** Vừa đi tới gần một chỗ: cảnh thoại nào chờ ở đó thì phát, cảnh chỉ phát một lần. */
export function arrive(spot: SpotId) {
  const { carrying, job, isBack, settled, part, plan } = getDay()
  if (carrying) return
  if (spot === 'board' && !job) {
    if (plan.id === 'job_day1') signal('opening', 'board')
    else signal('job_offer', plan.id)
  }
  if (spot === 'beach' && job === 'job_day1' && !isBack) signal('opening', 'beach')
  if (spot === 'father_boat' && part === 'evening') signal('opening', 'father_boat')
  if (spot === 'home' && isBack && settled) signal('dinner', plan.id)
}

function scaleLabel() {
  const { carrying, isBack, settled } = getDay()
  if (carrying) return 'đặt giỏ cá lên cân'
  return isBack && !settled ? 'cân hàng' : 'nói chuyện với chị Ba Ngân'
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
    tu: 'nói chuyện với ông Tư',
    may: 'nói chuyện với Mây',
    hai: 'nói chuyện với anh Hai',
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

/** Cân, bán hết và nhận thưởng một lần, rồi đứng lại trên bến. */
export function weighIn() {
  const { id } = todayPlan()
  const [main] = jobResults()
  settleJob()
  sellAll()
  closePanel()
  // hai lượt đầu mới bắt buộc, chưa xong việc 2 cũng nghe được mẹo của ông Tư
  if (main.isDone || id === 'job_day2') signal('job_done', id)
  replan()
  save()
}

/** Rời kệ đồ quay ra bến. */
export function backToShore() {
  replan()
  setState({ phase: 'shore' })
  save()
}

/** Ngủ tới sáng. Hàng chưa bán thì endDay bán nốt. */
export function sleep() {
  setPanel(null)
  endDay()
  startMorning()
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
