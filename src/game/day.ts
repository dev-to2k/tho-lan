// Một ngày chơi: buổi, việc hôm nay, mục tiêu. Số và việc nằm ở data/day.json (phòng thiết kế giữ), không import three.
import data from './data/day.json' with { type: 'json' }
import speciesData from './data/species.json' with { type: 'json' }
import type { GearId } from './career/types.ts'
import type { SpeciesId } from './types.ts'
import { depart, getCareer, gearOffer } from './career/career.ts'
import { isDayMode } from './mode.ts'
import { createStore, getState, setState } from './store.ts'

const KEY = 'tho-lan.day'

export type DayPart = 'morning' | 'afternoon' | 'evening'
export type SpotId = 'scale' | 'board' | 'shop' | 'tu' | 'boat' | 'beach' | 'father_boat' | 'home'
export type Panel = 'job' | 'weigh' | 'sleep'

interface Order {
  species: SpeciesId
  count: number
  cash: number
}

/** count: đủ số con này. no_damage: mọi con của đơn chính còn đủ râu. */
type Bonus = { kind: 'count'; species: SpeciesId; count: number; cash: number } | { kind: 'no_damage'; cash: number }

interface DayPlan {
  /** id việc, cũng là target của cảnh thoại job_offer và job_done */
  id: string
  go: 'wade' | 'boat'
  main: Order
  bonus: Bonus
  when?: { missing?: GearId; has?: GearId; notCaught?: SpeciesId }
  partOfDay?: 'morning' | 'afternoon'
  shiftTimeSec?: number
  kgEach?: number
}

interface DayState {
  /** đang chơi bản có bến */
  active: boolean
  part: DayPart
  /** việc đang ghi trên bảng */
  plan: DayPlan
  /** id việc đã nhận, null khi chưa nhận */
  job: string | null
  /** đã đi lặn về, việc còn lại là trên bờ */
  isBack: boolean
  /** đã cân và trả thưởng */
  settled: boolean
  /** mở màn: còn đang vác giỏ cá thuê tới cân */
  carrying: boolean
  hasCaughtLobster: boolean
  /** bảng đang mở trên bến, game dừng */
  panel: Panel | null
  /** chỗ bấm được đang đứng gần, do engine đặt */
  near: SpotId | null
}

const FIXED = data.fixedDays as DayPlan[]
const FRESH = { job: null, isBack: false, settled: false, panel: null, near: null }

const store = createStore<DayState>({
  ...FRESH, active: isDayMode, part: 'morning', plan: FIXED[0], carrying: false, hasCaughtLobster: false,
})

export const getDay = store.getState
export const useDay = store.useStore
export const setNear = (near: SpotId | null) => store.setState({ near })
export const setPanel = (panel: Panel | null) => store.setState({ panel })

// --- Chọn việc ---

const owns = (id: GearId) => getCareer().gear.includes(id)

/** Mấy việc đầu chọn theo món đồ đang có, không theo số ngày. */
function isDue({ when = {} }: DayPlan) {
  if (when.missing && owns(when.missing)) return false
  if (when.has && !owns(when.has)) return false
  return !(when.notCaught && getDay().hasCaughtLobster)
}

const pickOne = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** Đơn thường ngày ở Bãi Rạn, mức 1. Mức 2-4 và vùng khác nối sau. */
function rollOrder(): DayPlan {
  const counts = data.orders.countByLevel.zone_reef
  const species = pickOne(['top_shell', 'green_lobster'] as const)
  const [count] = counts[species]
  const { mainPct, bonusPct, roundTo } = data.orders.reward
  const { kgMin, kgMax, pricePerKg } = speciesData.species[species]
  const worth = count * (kgMin + (kgMax - kgMin) / 3) * pricePerKg
  const cash = (share: number) => Math.round((share * worth) / roundTo) * roundTo
  const bonus: Bonus =
    species === 'green_lobster'
      ? { kind: 'no_damage', cash: cash(bonusPct) }
      : { kind: 'count', species, count: count + data.orders.bonusKinds.extra.add, cash: cash(bonusPct) }
  return { id: 'order', go: 'boat', main: { species, count, cash: cash(mainPct) }, bonus }
}

const pickPlan = () => FIXED.find(isDue) ?? rollOrder()

export const todayPlan = () => getDay().plan

/** Giờ của một lượt lặn, undefined thì theo luật chung. */
export const shiftSeconds = () => (getDay().active ? todayPlan().shiftTimeSec : undefined)

/** Chưa có kính thì rìa màn hình nhòe. */
export const hasClearVision = () => !getDay().active || owns('mask_old')

// --- Lưu ---

/** Chỉ ghi phần sống qua lần tải trang. Kèm số ngày: bỏ dở chuyến lặn thì ngày nhảy, bản ghi cũ tự hết hạn. */
function setDay(partial: Partial<DayState>) {
  store.setState(partial)
  const { panel: _panel, near: _near, active: _active, ...kept } = getDay()
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: getState().day, ...kept }))
  } catch {
    // Trình duyệt chặn lưu: ngày chơi chỉ sống trong phiên này.
  }
}

/** Sáng mới. Ván mới thì mở màn bằng giỏ cá trên tay. */
export function startMorning(isNewGame = false) {
  if (isNewGame) store.setState({ hasCaughtLobster: false })
  setDay({ ...FRESH, part: 'morning', plan: pickPlan(), carrying: isNewGame })
}

/** Mở lại ván: về đúng buổi đã lưu, không khớp ngày thì là sáng. Đang ở dưới nước lúc tắt thì làm lại từ bến. */
export function loadDay() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (DayState & { day: number }) | null
    store.setState({ hasCaughtLobster: saved?.hasCaughtLobster === true })
    if (!saved || saved.day !== getState().day || !saved.plan?.main) return startMorning()
    setDay({ ...saved, active: isDayMode, panel: null, near: null })
  } catch {
    startMorning()
  }
}

// --- Đi qua một ngày ---

export const putDownBasket = () => setDay({ carrying: false })
export const takeJob = () => setDay({ job: todayPlan().id, carrying: false })

/** Ra biển: lội từ bãi cạn, hoặc đi thuyền. */
export function leaveShore() {
  setState({ prompt: null, action: null })
  if (todayPlan().go === 'boat') setState({ phase: 'voyage' })
  else depart('zone_reef')
}

/** Thuyền tới nơi, hoặc người chơi bấm bỏ qua. */
export function endVoyage() {
  if (getState().phase !== 'voyage') return
  if (getDay().isBack) setState({ phase: 'shore' })
  else depart('zone_reef')
}

/** Phase sau khi lên khỏi nước. Ngất thì được đưa thẳng về bến. */
export function phaseAfterDive(hasFainted: boolean) {
  const { plan } = getDay()
  setDay({ isBack: true, part: plan.partOfDay === 'morning' && plan.go === 'wade' ? 'morning' : 'evening' })
  return plan.go === 'boat' && !hasFainted ? 'voyage' : 'shore'
}

const canBuy = (id: GearId) => gearOffer(id).kind === 'ready'

/** Rời vựa: mua được kính rồi thì chiều nay lặn thêm lượt nữa, không thì hết ngày. */
export function planAfternoon() {
  const { part, isBack, settled } = getDay()
  if (part !== 'morning' || !isBack || !settled || canBuy('mask_old')) return
  const next = pickPlan()
  if (next.partOfDay === 'afternoon') setDay({ ...FRESH, part: 'afternoon', plan: next })
  else setDay({ part: 'evening' })
}

// --- Mục tiêu ---

export interface Goal {
  text: string
  done: number
  need: number
}

export interface JobResult extends Goal {
  reward: number
  isDone: boolean
}

const caughtOf = (species: SpeciesId) => getState().bag.filter((item) => item.species === species)
const nameOf = (species: SpeciesId) => speciesData.species[species].nameVi

const withReward = (goal: Goal, reward: number): JobResult => ({ ...goal, reward, isDone: goal.done >= goal.need })

function mainResult({ main }: DayPlan) {
  const done = Math.min(main.count, caughtOf(main.species).length)
  return withReward({ text: nameOf(main.species), need: main.count, done }, main.cash)
}

function bonusResult({ main, bonus }: DayPlan) {
  if (bonus.kind === 'count') {
    const done = Math.min(bonus.count, caughtOf(bonus.species).length)
    return withReward({ text: `Đủ ${bonus.count} ${nameOf(bonus.species).toLowerCase()}`, need: bonus.count, done }, bonus.cash)
  }
  const caught = caughtOf(main.species)
  const isKept = caught.length >= main.count && caught.every((item) => !item.damaged)
  return withReward({ text: 'Không con nào gãy râu', need: 1, done: isKept ? 1 : 0 }, bonus.cash)
}

/** Việc chính và việc thêm so với túi hàng lúc này. */
export const jobResults = () => [mainResult(todayPlan()), bonusResult(todayPlan())]

/** Mục tiêu chính của hôm nay, null khi chưa nhận việc hoặc đã cân xong. */
export function goalOf(): Goal | null {
  const { job, settled } = getDay()
  return job && !settled ? mainResult(todayPlan()) : null
}

/** Ngất thì không có thưởng. */
export const rewardTotal = () =>
  getState().saleMult < 1 ? 0 : jobResults().reduce((sum, { isDone, reward }) => sum + (isDone ? reward : 0), 0)

/** Trả thưởng một lần cho mỗi việc. */
export function settleJob() {
  const { job, settled, hasCaughtLobster } = getDay()
  if (!job || settled) return
  const reward = rewardTotal()
  const { money, totalEarned } = getState()
  setDay({ settled: true, hasCaughtLobster: hasCaughtLobster || caughtOf('green_lobster').length > 0 })
  setState({ money: money + reward, totalEarned: totalEarned + reward })
}

/** Món đầu đời đang đủ tiền mua. */
function nextBuy() {
  if (canBuy('mask_old')) return 'Mua cái kính lặn cũ trên kệ'
  return owns('mask_old') && canBuy('bag_net') ? 'Mua cước cho Mây đan túi' : null
}

/** Việc nên làm kế và chỗ cần tới. */
export function nextStep(): { text: string; spot: SpotId } {
  const { job, isBack, settled, carrying } = getDay()
  if (carrying) return { text: 'Đem giỏ cá tới cân', spot: 'scale' }
  if (isBack && !settled) return { text: 'Đem hàng lên cân', spot: 'scale' }
  const buy = isBack ? nextBuy() : null
  if (buy) return { text: buy, spot: 'shop' }
  if (isBack) return { text: 'Về nhà ăn tối với Mây', spot: 'home' }
  if (!job) return { text: 'Tới bảng nhận việc', spot: 'board' }
  if (todayPlan().go === 'boat') return { text: 'Ra cầu, lên thuyền ông Tư', spot: 'boat' }
  return { text: 'Lội ra bãi cạn', spot: 'beach' }
}
