// Một ngày chơi: buổi, việc hôm nay, mục tiêu. Số và việc nằm ở data/day.json, không import three.
import data from './data/day.json' with { type: 'json' }
import type { SpeciesId } from './types.ts'
import { SPECIES } from './balance.ts'
import { createStore, getState, setState } from './store.ts'

const KEY = 'tho-lan.day'

export type DayPart = 'morning' | 'evening'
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
  shiftTimeSec?: number
  main: Order
  bonus: Bonus
}

interface DayState {
  /** đang chơi bản có bến (#ngay) */
  active: boolean
  part: DayPart
  /** id việc đã nhận, null khi chưa nhận */
  job: string | null
  /** đã cân và trả thưởng việc hôm nay */
  settled: boolean
  /** bảng đang mở trên bến, game dừng */
  panel: Panel | null
  /** chỗ bấm được đang đứng gần, do engine đặt */
  near: SpotId | null
}

const FRESH = { part: 'morning' as DayPart, job: null, settled: false, panel: null, near: null }

/** Link artifact không truyền được ?ngay=1 nên nhận cả hash. */
const isOn = /[?#&](ngay|ben)\b/.test((globalThis.location?.search ?? '') + (globalThis.location?.hash ?? ''))
const store = createStore<DayState>({ ...FRESH, active: isOn })

export const getDay = store.getState
export const useDay = store.useStore
export const setNear = (near: SpotId | null) => store.setState({ near })
export const setPanel = (panel: Panel | null) => store.setState({ panel })

const PLANS = data.fixedDays.map(({ day, ...plan }) => ({ ...plan, id: `day_${day}` })) as DayPlan[]

// Đơn tự sinh từ ngày 4 và điều kiện "có que mới được đi thuyền" cần đồ nghề của bản đầy đủ, chưa nối.
export const planOf = (day: number) => PLANS[Math.min(day, PLANS.length) - 1]

export const todayPlan = () => planOf(getState().day)

/** Giờ của một lượt lặn hôm nay, undefined thì theo luật chung. */
export const shiftSeconds = () => (getDay().active ? todayPlan().shiftTimeSec : undefined)

// --- Lưu ---

/** Chỉ ghi phần sống qua lần tải trang. Kèm số ngày: bỏ dở chuyến lặn thì ngày nhảy, bản ghi cũ tự hết hạn. */
function setDay(partial: Partial<DayState>) {
  store.setState(partial)
  const { part, job, settled } = getDay()
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: getState().day, part, job, settled }))
  } catch {
    // Trình duyệt chặn lưu: ngày chơi chỉ sống trong phiên này.
  }
}

export const startMorning = () => setDay(FRESH)

/** Mở lại ván: về đúng buổi đã lưu, không khớp ngày thì là sáng. */
export function loadDay() {
  startMorningUnsaved()
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<DayState> & { day: number }) | null
    if (!saved || saved.day !== getState().day) return
    const isToday = saved.job === todayPlan().id
    setDay({ part: saved.part === 'evening' ? 'evening' : 'morning', job: isToday ? todayPlan().id : null, settled: saved.settled === true })
  } catch {
    // Bản ghi hỏng thì coi như sáng.
  }
}

const startMorningUnsaved = () => store.setState(FRESH)

// --- Đi qua một ngày ---

export const takeJob = () => setDay({ job: todayPlan().id })

export const comeHome = () => setDay({ part: 'evening' })

/** Ra biển: ngày đầu lội, sau đó đi thuyền. */
export function leaveShore() {
  setState({ phase: todayPlan().go === 'boat' ? 'voyage' : 'surface', prompt: null, action: null })
}

/** Thuyền tới nơi, hoặc người chơi bấm bỏ qua. */
export function endVoyage() {
  if (getState().phase !== 'voyage') return
  setState({ phase: getDay().part === 'morning' ? 'surface' : 'shore' })
}

/** Phase sau khi lên khỏi nước. Ngất thì được đưa thẳng về bến. */
export function phaseAfterDive(hasFainted: boolean) {
  comeHome()
  return todayPlan().go === 'boat' && !hasFainted ? 'voyage' : 'shore'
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
const nameOf = (species: SpeciesId) => SPECIES[species].name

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
  const intact = caughtOf(main.species).filter((item) => !item.damaged).length
  const isKept = intact >= main.count && intact === caughtOf(main.species).length
  return withReward({ text: 'Không con nào gãy râu', need: 1, done: isKept ? 1 : 0 }, bonus.cash)
}

/** Việc chính và việc thêm so với túi hàng lúc này. */
export const jobResults = () => [mainResult(todayPlan()), bonusResult(todayPlan())]

/** Mục tiêu chính của hôm nay, null khi chưa nhận việc hoặc đã cân xong. */
export function goalOf(): Goal | null {
  const { job, settled } = getDay()
  return job && !settled ? mainResult(todayPlan()) : null
}

/** Trả thưởng một lần mỗi ngày. Trả về số tiền thưởng. */
export function settleJob() {
  const { job, settled } = getDay()
  if (!job || settled) return 0
  const reward = jobResults().reduce((sum, result) => sum + (result.isDone ? result.reward : 0), 0)
  const { money, totalEarned } = getState()
  setDay({ settled: true })
  setState({ money: money + reward, totalEarned: totalEarned + reward })
  return reward
}

/** Việc nên làm kế và chỗ cần tới. */
export function nextStep(): { text: string; spot: SpotId } {
  const { part, job, settled } = getDay()
  if (part === 'morning' && !job) return { text: 'Tới bảng của chị Ba Ngân nhận việc', spot: 'board' }
  if (part === 'morning' && todayPlan().go === 'boat') return { text: 'Ra cầu, lên thuyền ông Tư', spot: 'boat' }
  if (part === 'morning') return { text: 'Lội ra bãi nông', spot: 'beach' }
  if (getState().bag.length > 0 || (job && !settled)) return { text: 'Đem hàng lên cân', spot: 'scale' }
  return { text: 'Về nhà ngủ, mai làm tiếp', spot: 'home' }
}
