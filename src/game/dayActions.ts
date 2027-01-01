// Những gì người chơi làm được trên bến. Engine gọi interact và arrive, giao diện gọi phần còn lại.
import { pause, resume, save, sellAll } from './actions.ts'
import { buyGear, endDay, getCareer } from './career/career.ts'
import {
  getDay, jobResults, leaveShore, putDownBasket, replan, setNight, setPanel, settleJob, starterGear, startMorning, takeJob, todayPlan, travelTo, nextBoatPart, type Panel, type SpotId,
} from './day.ts'
import type { GearId } from './career/types.ts'
import { emit, getState, setState } from './store.ts'
import { signal } from '../story/director.ts'
import { t } from '../i18n/i18n.ts'

function openPanel(panel: Panel) {
  setPanel(panel)
  pause()
}

export function closePanel() {
  setPanel(null)
  resume()
}

/** Mở lại bảng việc ở bất cứ đâu, cả lúc đang lặn. */
export const openJob = () => openPanel('job')

/** Chưa có túi thì kệ chỉ bày món kế tiếp, mở bảng nhỏ ngay trên bến. */
function openShop() {
  if (starterGear()) return openPanel('shop')
  setState({ phase: 'market', prompt: null, action: null })
}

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
  board: openJob,
  shop: openShop,
  tu: () => signal('talk', 'npc_tu'),
  may: () => signal('talk', 'npc_may'),
  hai: () => signal('talk', 'npc_hai'),
  boat: goToSea,
  beach: goToSea,
  father_boat: () => openPanel('repair'),
  home: () => openPanel('sleep'),
}

/** Bấm hành động khi đang đứng ở một chỗ. */
export const interact = (spot: SpotId) => USE[spot]()

/** Vừa đi tới gần một chỗ: cảnh thoại nào chờ ở đó thì phát, cảnh chỉ phát một lần. */
export function arrive(spot: SpotId) {
  const { carrying, job, isBack, settled, part, plan } = getDay()
  if (carrying) return
  if (spot === 'scale' && isBack && !settled && getState().bag.length > 0) signal('chapter_enter', 'ch0')
  if (spot === 'board' && !job) {
    if (plan.id === 'job_day1' && getState().day > 1) signal('job_repeat', null)
    else if (plan.id === 'job_day1') signal('opening', 'board')
    else signal('job_offer', plan.id)
  }
  if (spot === 'beach' && job === 'job_day1' && !isBack) signal('opening', 'beach')
  if (spot === 'father_boat' && part === 'evening') signal('opening', 'father_boat')
  if (spot === 'home' && isBack && settled) signal('dinner', plan.id)
}

function scaleLabel() {
  const { carrying, isBack, settled } = getDay()
  if (carrying) return t('đặt giỏ cá lên cân')
  return isBack && !settled ? t('cân hàng') : t('nói chuyện với chị Ba Ngân')
}

/** Lời nhắc ở chỗ đang đứng, null khi lúc này không làm gì được ở đó. */
export function spotLabel(spot: SpotId): string | null {
  const { job, isBack, settled, carrying } = getDay()
  if (spot === 'scale') return scaleLabel()
  if (carrying) return null
  const { go } = todayPlan()
  const canLeave = job !== null && !isBack
  const labels: Record<Exclude<SpotId, 'scale'>, string | null> = {
    board: isBack ? null : t('xem bảng việc'),
    shop: t('xem kệ đồ nghề'),
    tu: t('nói chuyện với ông Tư'),
    // Mây đứng sát cửa: tối về thì ưu tiên vào nhà
    may: isBack && settled ? null : t('nói chuyện với Mây'),
    hai: t('nói chuyện với anh Hải'),
    boat: canLeave && go === 'boat' ? t('lên thuyền ra khơi') : null,
    beach: canLeave && go === 'wade' ? t('hít hơi, lặn xuống') : null,
    // ngày đầu chỉ đứng nhìn, từ ngày hai mới tính chuyện sửa
    father_boat: getState().day > 1 && nextBoatPart() ? t('xem thuyền của cha') : null,
    home: isBack && settled ? t('vào nhà ăn tối') : null,
  }
  return labels[spot]
}

export function acceptJob() {
  takeJob()
  emit({ type: 'jobTaken' })
  closePanel()
}

/** Mua món trên kệ nhỏ. Trả về true khi ông Tư vừa tặng que. */
export function buyStarter(id: 'mask_old' | 'bag_net') {
  const hadLure = getCareer().gear.includes('tool_lure')
  if (!buyGear(id)) return false
  emit({ type: 'upgraded', id })
  return !hadLure && getCareer().gear.includes('tool_lure')
}

/** Đóng kệ nhỏ. Vừa có kính thì bảng đổi sang việc buổi chiều. */
export function leaveShop() {
  replan()
  closePanel()
  save()
}

/** Góp một lần cho thuyền của cha. */
export function payForBoat(id: GearId) {
  if (!buyGear(id)) return false
  save()
  return true
}

/** Góp xong thì đứng lùi ra cho thấy trọn chiếc thuyền vừa đổi. */
export function seeBoat() {
  travelTo('father_boat')
  closePanel()
}

export const openTravel = () => openPanel('travel')

/** Chọn một chỗ trong danh sách đi nhanh. */
export function goTo(spot: SpotId) {
  travelTo(spot)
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
  else signal('job_short', null)
  replan()
  save()
}

/** Rời kệ đồ quay ra bến. */
export function backToShore() {
  replan()
  setState({ phase: 'shore' })
  save()
}

/** Lên giường: màn hình tối dần, giao diện gọi sleep khi đã tối hẳn. */
export function lieDown() {
  setNight('falling')
  emit({ type: 'sleep' })
}

/** Sang ngày lúc đang tối. Hàng chưa bán thì endDay bán nốt. */
export function sleep() {
  setPanel(null)
  endDay()
  startMorning()
  setState({ phase: 'shore' })
  save()
  emit({ type: 'newDay' })
}

/** Bỏ qua phần đi bộ: nhận việc và ra khơi luôn. */
export function skipToSea() {
  const { isBack, job } = getDay()
  if (isBack) return
  takeJob()
  if (!job) emit({ type: 'jobTaken' })
  setPanel(null)
  goToSea()
}
