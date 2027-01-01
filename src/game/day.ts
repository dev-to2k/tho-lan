// Một ngày chơi: buổi, việc hôm nay, mục tiêu. Số và việc nằm ở data/day.json (phòng thiết kế giữ), không import three.
import data from './data/day.json' with { type: 'json' }
import speciesData from './data/species.json' with { type: 'json' }
import type { CareerSpecies, Gear, GearId, Order } from './career/types.ts'
import { checkOrder, depart, gearOffer, getCareer, setCareer, takeOrder } from './career/career.ts'
import { judgeOrder } from './career/orders.ts'
import { GEAR } from './career/rules.ts'
import { isDayMode } from './mode.ts'
import { createStore, emit, getState, setState } from './store.ts'
import { t } from '../i18n/i18n.ts'

const KEY = 'tho-lan.day'

export type DayPart = 'morning' | 'afternoon' | 'evening'
export type SpotId = 'scale' | 'board' | 'shop' | 'tu' | 'boat' | 'beach' | 'father_boat' | 'home' | 'may' | 'hai'
export type Panel = 'job' | 'weigh' | 'sleep' | 'shop' | 'travel' | 'repair'

interface DayPlan extends Order {
  /** id việc, cũng là target của cảnh thoại job_offer và job_done */
  id: string
  go: 'wade' | 'boat'
  when?: { missing?: GearId; has?: GearId; notCaught?: CareerSpecies }
  partOfDay?: 'morning' | 'afternoon'
  /** ngày tập: mọi ổ nặng như nhau để chắc chắn đủ tiền */
  kgEach?: number
  /** số con riêng cho việc này, thay số trong species.json */
  spawn?: Partial<Record<CareerSpecies, number>>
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
  /** đã cân, bán và nhận thưởng */
  settled: boolean
  /** mở màn: còn đang vác giỏ cá thuê tới cân */
  carrying: boolean
  hasCaughtLobster: boolean
  /** bảng đang mở trên bến, game dừng */
  panel: Panel | null
  /** chỗ bấm được đang đứng gần, do engine đặt */
  near: SpotId | null
  /** chỗ vừa bấm đi nhanh, engine lấy bằng takeTravel() */
  travel: SpotId | null
  /** cờ chỉ đường nằm ngoài khung hình về phía nào */
  flagSide: 'left' | 'right' | null
  /** tên game đã hiện ở lần chúi xuống đầu tiên */
  titled: boolean
  /** tên món Bảy đang mặc trên thuyền */
  dressing: string | null
  /** vừa bấm bỏ qua trên thuyền, engine lấy bằng takeSkip() */
  skip: boolean
  /** màn tối sang ngày: đang tối dần hoặc đang sáng lại */
  night: 'falling' | 'rising' | null
  /** totalEarned lúc sáng, để biết hôm nay được bao nhiêu */
  earnedBefore: number
}

const FIXED = data.fixedDays as DayPlan[]
const FRESH = { job: null, isBack: false, settled: false, panel: null, near: null }

const store = createStore<DayState>({
  ...FRESH, active: isDayMode, part: 'morning', plan: FIXED[0], carrying: false, hasCaughtLobster: false, titled: false,
  travel: null, flagSide: null, dressing: null, skip: false, night: null, earnedBefore: 0,
})

export const getDay = store.getState
export const useDay = store.useStore
export const setNear = (near: SpotId | null) => store.setState({ near })
export const setPanel = (panel: Panel | null) => store.setState({ panel })
export const setDressing = (dressing: string | null) => store.setState({ dressing })
export const setFlagSide = (flagSide: DayState['flagSide']) => store.setState({ flagSide })
export const setNight = (night: DayState['night']) => store.setState({ night })

// --- Chọn việc ---

const owns = (id: GearId) => getCareer().gear.includes(id)

/** Mấy việc đầu chọn theo món đồ đang có, không theo số ngày. */
function isDue({ when = {} }: DayPlan) {
  if (when.missing && owns(when.missing)) return false
  if (when.has && !owns(when.has)) return false
  return !(when.notCaught && getDay().hasCaughtLobster)
}

const pickOne = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** Đơn thường ngày ở Bãi Rạn, mức khó do đội kinh tế giữ. Vùng khác nối sau. */
function rollOrder(): DayPlan {
  const zone = 'zone_reef'
  const { orderLevel, lastOrderSpecies } = getCareer()
  const species = pickOne((['top_shell', 'green_lobster'] as const).filter((id) => id !== lastOrderSpecies[zone]))
  const count = data.orders.countByLevel[zone][species][orderLevel[zone] - 1]
  const { mainPct, bonusPct, roundTo } = data.orders.reward
  const { kgMin, kgMax, pricePerKg } = speciesData.species[species]
  const worth = count * (kgMin + (kgMax - kgMin) / 3) * pricePerKg
  const cash = (share: number) => Math.round((share * worth) / roundTo) * roundTo
  const kind = species === 'green_lobster' ? 'no_damage' : 'extra'
  return { id: 'order', go: 'boat', zone, main: { species, count, cash: cash(mainPct) }, bonus: { kind, cash: cash(bonusPct) } }
}

const pickPlan = () => FIXED.find(isDue) ?? rollOrder()

export const todayPlan = () => getDay().plan

/** Chưa có kính thì rìa màn hình nhòe. */
export const hasClearVision = () => !getDay().active || owns('mask_old')

// --- Lưu ---

/** Chỉ ghi phần sống qua lần tải trang. Kèm số ngày: bỏ dở chuyến lặn thì ngày nhảy, bản ghi cũ tự hết hạn. */
function setDay(partial: Partial<DayState>) {
  store.setState(partial)
  if (!getDay().active) return
  const { panel: _panel, near: _near, active: _active, travel: _travel, dressing: _dressing, flagSide: _flagSide, skip: _skip, night: _night, ...kept } = getDay()
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...kept, day: getState().day }))
  } catch {
    // Trình duyệt chặn lưu: ngày chơi chỉ sống trong phiên này.
  }
}

/** Sáng mới. Ván mới thì mở màn bằng giỏ cá trên tay. */
export function startMorning(isNewGame = false) {
  if (isNewGame) store.setState({ hasCaughtLobster: false, titled: false })
  setDay({ ...FRESH, part: 'morning', plan: pickPlan(), carrying: isNewGame, earnedBefore: getState().totalEarned })
  if (isNewGame && getDay().active) emit({ type: 'openingScale' })
}

/** Mở lại ván: về đúng buổi đã lưu, không khớp ngày thì là sáng. */
export function loadDay() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (DayState & { day: number }) | null
    store.setState({ hasCaughtLobster: saved?.hasCaughtLobster === true })
    if (!saved || saved.day !== getState().day || !saved.plan?.main) return startMorning()
    setDay({ ...saved, active: isDayMode, panel: null, near: null, travel: null, night: null, earnedBefore: saved.earnedBefore ?? getState().totalEarned })
    // tắt trang ở màn ngất: lượt đó coi như đã lặn xong
    if (getCareer().blackedOut && saved.job && !saved.isBack) {
      phaseAfterDive(true)
      checkOrder(0)
    }
    // tắt trang ngay trên kệ, vừa mua mà chưa kịp đổi việc
    replan()
  } catch {
    startMorning()
  }
}

// --- Đi qua một ngày ---

export const putDownBasket = () => setDay({ carrying: false })

export const markTitled = () => setDay({ titled: true })

/** Ghi tên lên bảng. Đơn đưa cho đội kinh tế chấm lúc lên bờ. */
export function takeJob() {
  const { id, zone, main, bonus, shiftTimeSec, marketMult } = todayPlan()
  takeOrder({ zone, main, bonus, shiftTimeSec, marketMult })
  setDay({ job: id, carrying: false })
}

/** Ra biển: lội từ bãi cạn, hoặc đi thuyền. */
export function leaveShore() {
  setState({ prompt: null, action: null })
  if (todayPlan().go === 'boat') setState({ phase: 'voyage' })
  else depart('zone_reef')
}

/** Bấm lúc thuyền chạy thì tới nơi luôn, bấm lúc mặc đồ thì xuống nước luôn. */
export const skipVoyage = () => store.setState({ skip: true })

export function takeSkip() {
  const { skip } = getDay()
  if (skip) store.setState({ skip: false })
  return skip
}

/** Thuyền tới nơi và mặc đồ xong. */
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

/** Mua được kính rồi thì chiều nay lặn thêm lượt nữa, không thì hết ngày. Sáng vừa sắm đồ thì bảng đổi việc theo. */
export function replan() {
  const { part, job, isBack, settled, plan } = getDay()
  if (!job) {
    // Đơn bốc thăm thì giữ nguyên, không cho ghé kệ để đổi đơn.
    if (plan.id !== 'order' || FIXED.some(isDue)) setDay({ plan: pickPlan() })
    return
  }
  if (part !== 'morning' || !isBack || !settled || canBuy('mask_old')) return
  const next = pickPlan()
  if (next.partOfDay !== 'afternoon') return setDay({ part: 'evening' })
  // sáng có ngất thì lượt chiều vẫn được tính đơn như thường
  setCareer({ blackedOut: false })
  setDay({ ...FRESH, part: 'afternoon', plan: next })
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

const countOf = (species: CareerSpecies) => getState().bag.filter((item) => item.species === species).length
const nameOf = (species: CareerSpecies) => t(speciesData.species[species].nameVi)
const capped = (count: number, species: CareerSpecies) => ({ need: count, done: Math.min(count, countOf(species)) })

const mainGoal = ({ main }: DayPlan): Goal => ({ text: nameOf(main.species), ...capped(main.count, main.species) })

function bonusGoal({ main, bonus }: DayPlan, isDone: boolean): Goal {
  const flag = { need: 1, done: isDone ? 1 : 0 }
  if (bonus?.kind === 'no_damage') return { text: t(data.orders.bonusKinds.no_damage.text), ...flag }
  if (bonus?.kind === 'air_left') return { text: t(data.orders.bonusKinds.air_left.text), ...flag }
  const species = bonus?.kind === 'count' ? bonus.species : main.species
  const count = bonus?.kind === 'count' ? bonus.count : main.count + data.orders.bonusKinds.extra.add
  return { text: t('Đủ {count} {name}', { count, name: nameOf(species).toLowerCase() }), ...capped(count, species) }
}

/** Việc chính và việc thêm: kết quả đã chấm, hoặc tính theo túi hàng lúc này. */
export function jobResults(): JobResult[] {
  const plan = todayPlan()
  const result = getCareer().orderResult ?? judgeOrder(plan, { bag: getState().bag, airLeft: 1 })
  const main = { ...mainGoal(plan), reward: plan.main.cash, isDone: result.main }
  if (!plan.bonus) return [main]
  return [main, { ...bonusGoal(plan, result.bonus), reward: plan.bonus.cash, isDone: result.bonus }]
}

/** Mục tiêu chính của hôm nay, null khi chưa nhận việc hoặc đã cân xong. */
export function goalOf(): Goal | null {
  const { job, settled } = getDay()
  return job && !settled ? mainGoal(todayPlan()) : null
}

/** Xong việc chính rồi thì nhắc phần làm thêm còn đếm được, ví dụ con ốc thứ ba. */
export function extraGoal(): Goal | null {
  const main = goalOf()
  const plan = todayPlan()
  const isCounted = plan.bonus?.kind === 'extra' || plan.bonus?.kind === 'count'
  if (!main || main.done < main.need || getDay().isBack || !isCounted) return null
  return bonusGoal(plan, false)
}

/** Gọi trước khi bán, lúc hàng còn trong túi. */
export const settleJob = () => setDay({ settled: true, hasCaughtLobster: getDay().hasCaughtLobster || countOf('green_lobster') > 0 })

/** Bán được hôm nay, gồm cả tiền thưởng. */
export const earnedToday = () => getState().totalEarned - getDay().earnedBefore

// --- Đồ nghề ---

/** Trước khi có túi, kệ chỉ bán đúng một món này. */
export const starterGear = (): Gear | undefined => GEAR.find(({ id }) => (id === 'mask_old' || id === 'bag_net') && !owns(id))

/** Món kế tiếp để dành tiền: hai món đầu đời, rồi món rẻ nhất mua được mà hơn đồ đang dùng. */
export function nextGear(): Gear | undefined {
  const starter = starterGear()
  if (starter) return starter
  const isBetter = ({ group, tier }: Gear) => group === 'tool' || !GEAR.some((item) => item.group === group && item.tier >= tier && owns(item.id))
  const open = GEAR.filter((item) => !item.gift && ['ready', 'poor'].includes(gearOffer(item.id).kind) && isBetter(item))
  return open.sort((a, b) => a.price - b.price)[0]
}

const BOAT_PARTS = data.activities.boat_repair.gear as GearId[]

/** Đã góp mấy lần cho thuyền của cha, 0 tới 3. */
export const boatStage = () => BOAT_PARTS.filter(owns).length

/** Thuyền của cha xuống nước rồi thì khỏi đi nhờ ghe ông Tư. */
export const hasFatherBoat = () => boatStage() === BOAT_PARTS.length

/** Lần góp kế tiếp, không còn khi thuyền đã xuống nước. */
export const nextBoatPart = (): Gear | undefined => GEAR.find(({ id }) => id === BOAT_PARTS.find((part) => !owns(part)))

const canPayBoat = () => BOAT_PARTS.some(canBuy)

// --- Đi nhanh ---

/** Ngày đầu phải đi bộ cho biết đường. */
export const canTravel = () => getState().day >= data.fastTravel.fromDay

/** Chỗ tới được lúc này. Thuyền và bãi cạn là một: chỗ xuống nước của hôm nay. */
export const travelSpots = (): SpotId[] => ['board', 'scale', 'shop', todayPlan().go === 'boat' ? 'boat' : 'beach', ...(canPayBoat() ? ['father_boat' as const] : []), 'home']

export const travelTo = (travel: SpotId) => store.setState({ travel })

/** Engine gọi mỗi khung hình: lấy chỗ cần tới đúng một lần. */
export function takeTravel() {
  const { travel } = getDay()
  if (travel) store.setState({ travel: null })
  return travel
}

/** Món đầu đời đang đủ tiền mua. */
function nextBuy() {
  if (canBuy('mask_old')) return t('Mua cái kính lặn cũ trên kệ')
  return owns('mask_old') && canBuy('bag_net') ? t('Mua cước cho Mây đan túi') : null
}

/** Việc nên làm kế và chỗ cần tới. */
export function nextStep(): { text: string; spot: SpotId } {
  const { job, isBack, settled, carrying } = getDay()
  if (carrying) return { text: t('Đem giỏ cá tới cân'), spot: 'scale' }
  if (isBack && !settled) return { text: t('Đem hàng lên cân'), spot: 'scale' }
  const buy = isBack || !job ? nextBuy() : null
  if (buy) return { text: buy, spot: 'shop' }
  if (isBack) return { text: t('Về nhà ăn tối với Mây'), spot: 'home' }
  if (!job) return { text: t('Tới bảng nhận việc'), spot: 'board' }
  if (todayPlan().go === 'boat') return { text: hasFatherBoat() ? t('Ra cầu, lên thuyền của cha') : t('Ra cầu, lên thuyền ông Tư'), spot: 'boat' }
  return { text: t('Lội ra bãi cạn'), spot: 'beach' }
}
