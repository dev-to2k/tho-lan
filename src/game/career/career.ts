// Trạng thái và thao tác của bản đầy đủ. Giao diện chỉ gọi file này và các hằng số, hàm đọc trong rules.ts.
import economy from '../data/economy.json' with { type: 'json' }
import type { BizId, CareerCatch, CareerZone, GearId, Offer, Order, Requires } from './types.ts'
import { careerStore, forgetDive, save } from '../save.ts'
import { judgeOrder, nextOrderLevel, orderReward } from './orders.ts'
import { emit, getState, setState } from '../store.ts'
import {
  bizPrice, brandMult, BUSINESSES, dailyProfit, diveStats, dueGifts, dueTreasures, GEAR, initialCareer, meetsContract,
  canEnterZone, missingRequirement, openContract, quoteBag, reachedChapter, repeatMult, rollMarket, TREASURES, tripCost, ZONE_REQUIRES,
} from './rules.ts'
import { t } from '../../i18n/i18n.ts'

export const getCareer = careerStore.getState
export const setCareer = careerStore.setState
export const useCareer = careerStore.useStore

/** Vùng engine đã dựng xong, vào được thật. */
export const PLAYABLE_ZONES: CareerZone[] = ['zone_reef', 'zone_wall']

/** Gọi sau mỗi lần tiền, nợ, đồ hay cơ sở đổi. */
function settle() {
  const { money, debt } = getState()
  setCareer({ gear: [...getCareer().gear, ...dueGifts(getCareer())] })
  setCareer({ chapter: reachedChapter(money, debt, getCareer()) })
  setCareer({ treasures: [...getCareer().treasures, ...dueTreasures(getCareer())] })
  save()
}

/** Số đồ nghề của lượt này. Đơn của ngày tập có thể rút ngắn ca lặn. */
export function careerKit() {
  const { gear, order } = getCareer()
  const stats = diveStats(gear)
  return { ...stats, shiftTimeSec: order?.shiftTimeSec ?? stats.shiftTimeSec }
}

/** Hơi đầy và túi theo đồ đang có. */
export function diveSetup() {
  const { airMaxSec, bagKg, shiftTimeSec } = careerKit()
  return { oxygen: airMaxSec, oxygenMax: airMaxSec, bagCapacityKg: bagKg, shiftLeft: shiftTimeSec, depth: 0 }
}

/** Đưa bản đầy đủ về vạch xuất phát, trả về phần của GameState. */
export function startCareer() {
  setCareer({ ...initialCareer(), active: true })
  const { cash, debt } = economy.start
  return { money: cash, debt, ...diveSetup() }
}

// --- Mua ---

function offer(price: number, requires: Requires): Offer {
  const reason = missingRequirement(requires, getCareer())
  if (reason) return { kind: 'locked', price, reason }
  const missing = price - getState().money
  return missing > 0 ? { kind: 'poor', price, missing } : { kind: 'ready', price }
}

export function gearOffer(id: GearId): Offer {
  const item = GEAR.find((gear) => gear.id === id)
  if (!item) return { kind: 'locked', price: 0, reason: t('Chưa bán') }
  if (getCareer().gear.includes(id)) return { kind: 'owned' }
  if (item.gift) return { kind: 'locked', price: 0, reason: missingRequirement(item.requires, getCareer()) ?? '' }
  return offer(item.price, item.requires)
}

export function treasureOffer(id: string): Offer {
  const item = TREASURES.find((treasure) => treasure.id === id)
  if (!item) return { kind: 'locked', price: 0, reason: t('Chưa bán') }
  if (getCareer().treasures.includes(id)) return { kind: 'owned' }
  if (item.gift) return { kind: 'locked', price: 0, reason: missingRequirement(item, getCareer()) ?? '' }
  return offer(item.price, item)
}

/** Giá và điều kiện của cấp kế tiếp, 'owned' khi đã tối đa. */
export function bizOffer(id: BizId): Offer {
  const { maxLevel, requires } = BUSINESSES.find((item) => item.id === id)!
  const level = getCareer().biz[id]
  return level >= maxLevel ? { kind: 'owned' } : offer(bizPrice(id, level + 1), requires)
}

export function buyGear(id: GearId) {
  const found = gearOffer(id)
  if (found.kind !== 'ready') return false
  setCareer({ gear: [...getCareer().gear, id] })
  setState({ money: getState().money - found.price, ...diveSetup() })
  settle()
  return true
}

export function buyTreasure(id: string) {
  const found = treasureOffer(id)
  if (found.kind !== 'ready') return false
  setCareer({ treasures: [...getCareer().treasures, id] })
  setState({ money: getState().money - found.price })
  settle()
  return true
}

export function buyBiz(id: BizId) {
  const found = bizOffer(id)
  if (found.kind !== 'ready') return false
  const { biz } = getCareer()
  setCareer({ biz: { ...biz, [id]: biz[id] + 1 } })
  setState({ money: getState().money - found.price })
  settle()
  return true
}

/** Trả nợ số tiền tự chọn, trả về số đã trả thật */
export function payDebt(amount: number) {
  const { money, debt } = getState()
  const paid = Math.floor(Math.min(amount, money, debt))
  const isEnough = paid > 0 && paid >= Math.min(economy.debt.minPayment, debt)
  if (!isEnough) return 0
  setState({ money: money - paid, debt: debt - paid })
  settle()
  return paid
}

// --- Bán ---

export const careerSaleAmount = () => Math.round(quoteBag(getState().bag, getCareer()).total * getState().saleMult)

/** Giá một con theo chợ hôm nay. Con đã ở trong túi thì tính cả thứ tự bán, nên khớp với phiếu cân. */
export function careerPrice(item: CareerCatch) {
  const career = getCareer()
  const line = quoteBag(getState().bag, career).lines.find((sale) => sale.item.id === item.id)
  return line ? line.amount : quoteBag([item], career).total
}

/** Tiền thưởng của đơn, còn chờ tới lúc bán. */
export const pendingReward = () => (getCareer().orderPaid ? 0 : orderReward(getCareer()))

/** Trả về tiền hàng, chưa gồm tiền thưởng của đơn: thưởng cộng riêng, không tính vào điểm thương hiệu. */
export function sellCareerBag() {
  const { bag, money, totalEarned } = getState()
  if (bag.length === 0) return 0
  const amount = careerSaleAmount()
  const income = amount + pendingReward()
  const { diveRevenue, soldToday } = getCareer()
  const sold = { ...soldToday }
  for (const { species } of bag) sold[species] = (sold[species] ?? 0) + 1
  setCareer({ soldToday: sold, diveRevenue: diveRevenue + amount, orderPaid: true })
  setState({ bag: [], saleMult: 1, money: money + income, totalEarned: totalEarned + income })
  settle()
  emit({ type: 'sold', amount })
  return amount
}

// --- Đơn hàng ---

/** Nhận đơn ở bảng, trước khi ra khơi. Nhận đơn khác thì thay đơn cũ. */
export function takeOrder(order: Order) {
  setCareer({ order, orderResult: null, orderPaid: false })
  if (order.marketMult === 1) setCareer({ market: {} })
  save()
}

/** Chấm đơn lúc lên thuyền. Ngất hoặc đi vùng khác là trượt, không mất gì ngoài một mức. */
export function checkOrder(airLeft: number) {
  const { order, blackedOut, diveZone, orderLevel, lastOrderSpecies } = getCareer()
  if (!order) return
  const isValid = !blackedOut && diveZone === order.zone
  const orderResult = isValid ? judgeOrder(order, { bag: getState().bag, airLeft }) : { main: false, bonus: false }
  setCareer({
    orderResult,
    orderLevel: { ...orderLevel, [order.zone]: nextOrderLevel(orderLevel[order.zone], orderResult.main) },
    lastOrderSpecies: { ...lastOrderSpecies, [order.zone]: order.main.species },
  })
}

// --- Hợp đồng và ra khơi ---

/** Xét túi hàng lúc lên thuyền. */
export function checkContract() {
  const { diveZone, blackedOut, contractsDone } = getCareer()
  const contract = openContract(getCareer())
  if (!contract || blackedOut || diveZone !== contract.zone || !meetsContract(getState().bag, contract)) return
  setCareer({ contractsDone: [...contractsDone, contract.chapter] })
  settle()
}

/** Tiền làm ăn hôm nay, tính cả hàng còn trong túi vì ra khơi là bán luôn. */
function todayPayout() {
  const career = getCareer()
  const brand = brandMult({ ...career, diveRevenue: career.diveRevenue + careerSaleAmount() })
  return { amount: Math.round(dailyProfit(career.biz) * brand), brand }
}

function tripOffer(zone: CareerZone, budget: number): Offer {
  const price = tripCost(zone)
  if (!PLAYABLE_ZONES.includes(zone)) return { kind: 'locked', price, reason: t('Sắp mở') }
  const reason = missingRequirement(ZONE_REQUIRES[zone], getCareer())
  if (reason) return { kind: 'locked', price, reason }
  return price > budget ? { kind: 'poor', price, missing: price - budget } : { kind: 'ready', price }
}

/** Đi vùng này được không, xét cả tiền hàng và tiền làm ăn sắp nhận. Dùng với sail(). */
export const zoneOffer = (zone: CareerZone) => tripOffer(zone, getState().money + careerSaleAmount() + pendingReward() + todayPayout().amount)

/** Đi vùng này được không với số tiền đang có, sau khi đã sang ngày. Dùng với depart(). */
export const departOffer = (zone: CareerZone) => tripOffer(zone, getState().money)

/** Mới vào được một vùng thì chưa ghi lượt cũ, vì chưa có chỗ nào để đổi. */
function nextPastZones() {
  const career = getCareer()
  const openZones = PLAYABLE_ZONES.filter((id) => canEnterZone(id, career))
  if (openZones.length < 2) return []
  return [...career.pastZones, career.diveZone].slice(1 - economy.brand.repeatWindow)
}

/** Khách ngán còn bao nhiêu nếu chuyến tới đi vùng này. Chưa có cơ sở làm ăn thì luôn là 1, vì hệ số chỉ nhân tiền làm ăn. */
export function nextRepeatMult(zone: CareerZone) {
  const career = getCareer()
  if (dailyProfit(career.biz) === 0) return 1
  return repeatMult({ ...career, diveZone: zone, pastZones: nextPastZones() })
}

/** Hết ngày: bán nốt hàng, cộng tiền làm ăn, đổi giá chợ, sang ngày. Không đổi màn, mỗi ngày gọi đúng một lần. */
export function endDay() {
  const payout = todayPayout()
  // Hàng chưa bán thì bán luôn, để hợp đồng và phạt ngất không lẫn sang lượt sau.
  sellCareerBag()
  const { money, day, totalEarned } = getState()
  forgetDive()
  setCareer({ market: rollMarket(), soldToday: {}, diveRevenue: 0, blackedOut: false, order: null, orderResult: null, orderPaid: false, lastPayout: payout })
  setState({ day: day + 1, money: money + payout.amount, totalEarned: totalEarned + payout.amount })
  settle()
  return payout
}

/** Chọn vùng, trả phí chuyến rồi xuống nước. false khi không đi được. */
export function depart(zone: CareerZone) {
  if (departOffer(zone).kind !== 'ready') return false
  setCareer({ diveZone: zone, pastZones: nextPastZones() })
  setState({ zone, phase: 'surface', money: getState().money - tripCost(zone), ...diveSetup() })
  settle()
  return true
}

/** Sang ngày rồi ra khơi luôn. false khi không đi được. */
export function sail(zone: CareerZone) {
  if (getState().phase !== 'market' || zoneOffer(zone).kind !== 'ready') return false
  endDay()
  return depart(zone)
}
