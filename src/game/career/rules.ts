// Luật thuần: không đọc store, không đụng trình duyệt. Mọi con số lấy từ economy.json và species.json.
import economy from '../data/economy.json' with { type: 'json' }
import speciesData from '../data/species.json' with { type: 'json' }
import treasureData from '../data/treasures.json' with { type: 'json' }
import { pinchLoss } from '../balance.ts'
import { orderBrandAdd } from './orders.ts'
import type {
  BizId, Business, CareerCatch, CareerSpecies, CareerState, CareerZone, Chapter, ChapterId, Contract, Gear, GearId, Requires,
  SaleLine, Treasure,
} from './types.ts'
import { t } from '../../i18n/i18n.ts'

const CHAPTER_NAMES: Record<ChapterId, string> = {
  ch0: 'Tay trắng', ch1: 'Có nghề', ch2: 'Chủ thuyền', ch3: 'Ông chủ nhỏ',
  ch4: 'Tỷ phú đồng', ch5: 'Công ty', ch6: 'Tập đoàn', ch7: 'Tỷ phú đô',
}

export const ZONE_REQUIRES: Record<CareerZone, Requires> = {
  zone_reef: {},
  zone_wall: { gear: ['tank_small', 'boat_basket'] },
  zone_fjord: { gear: ['suit_dry', 'tank_twin'], chapter: 'ch3' },
}

export const SPECIES_IDS: CareerSpecies[] = ['top_shell', 'blue_crab', 'green_lobster', 'ornate_lobster', 'king_crab']
export const GEAR = (economy.gear as Gear[]).filter((item) => item.launch)
export const TREASURES = (treasureData as Treasure[]).filter((item) => item.launch)
export const BUSINESSES = economy.business.items as Business[]
export const CHAPTERS = economy.chapters.map((item) => ({ ...item, name: CHAPTER_NAMES[item.id as ChapterId] })) as Chapter[]
export const CONTRACTS = economy.contracts.items as Contract[]
export const ZONE_NAMES: Record<CareerZone, string> = { zone_reef: 'Bãi Rạn', zone_wall: 'Vách Hòn Mây', zone_fjord: 'Vịnh Sương' }

export const speciesName = (id: CareerSpecies) => speciesData.species[id].nameVi

export const initialCareer = (): CareerState => ({
  active: false,
  chapter: 'ch0',
  gear: [...economy.start.gear] as GearId[],
  treasures: [],
  biz: { biz_diver: 0, biz_cage: 0, biz_depot: 0, biz_fleet: 0, biz_plant: 0, biz_chain: 0, biz_export: 0 },
  reputation: 0,
  market: {},
  soldToday: {},
  diveRevenue: 0,
  diveZone: 'zone_reef',
  pastZones: [],
  blackedOut: false,
  contractsDone: [],
  order: null,
  orderResult: null,
  orderPaid: false,
  orderLevel: { zone_reef: 1, zone_wall: 1, zone_fjord: 1 },
  lastOrderSpecies: {},
  lastPayout: null,
})

// --- Điều kiện mở ---

const chapterRank = (id: ChapterId) => CHAPTERS.findIndex((chapter) => chapter.id === id)

/** Tên ngắn cho thẻ giá trên điện thoại, chỉ rộng chừng 90 px. */
export const SHORT_NAMES: Partial<Record<GearId, string>> = {
  mask_old: 'kính', bag_net: 'túi lưới', bag_crate: 'thùng lưới', fins_basic: 'chân vịt', suit_dry: 'đồ lặn khô',
  tank_small: 'bình nhỏ', tank_big: 'bình lớn', tank_twin: 'bình đôi', boat_basket: 'thuyền thúng',
  boat_fix_1: 'trám thuyền', boat_fix_2: 'thay ván', boat_wood: 'thuyền của cha',
}

/** Thứ đầu tiên còn thiếu, null khi đủ. */
export function missingRequirement({ gear = [], chapter }: Requires, career: CareerState) {
  const needed = GEAR.find((item) => gear.includes(item.id) && !career.gear.includes(item.id))
  if (needed) {
    const shortName = SHORT_NAMES[needed.id]
    return t('Cần {name}', { name: shortName ? t(shortName) : t(needed.name).toLowerCase() })
  }
  if (chapter && chapterRank(career.chapter) < chapterRank(chapter)) return t('Mở ở chặng {name}', { name: t(CHAPTER_NAMES[chapter]) })
  return null
}

export const canEnterZone = (zone: CareerZone, career: CareerState) => missingRequirement(ZONE_REQUIRES[zone], career) === null
export const tripCost = (zone: CareerZone) => economy.zoneTrip[zone]

// --- Làm ăn và tài sản ---

const round3 = (value: number) => Number(value.toPrecision(3))
const findBiz = (id: BizId) => BUSINESSES.find((item) => item.id === id)!

/** cấp tính từ 1 */
export function bizPrice(id: BizId, level: number) {
  const { basePrice, growth } = findBiz(id)
  return round3(basePrice * growth ** (level - 1))
}

export function bizProfit(id: BizId, level: number) {
  const { incomePerDay, costPerDay, growth } = findBiz(id)
  return round3((incomePerDay - costPerDay) * growth ** (level - 1))
}

/** tổng lời mỗi ngày của mọi cấp đã mua, chưa nhân thương hiệu */
export function dailyProfit(biz: CareerState['biz']) {
  let total = 0
  for (const { id } of BUSINESSES) {
    for (let level = 1; level <= biz[id]; level++) total += bizProfit(id, level)
  }
  return total
}

export const companyValue = (biz: CareerState['biz']) => dailyProfit(biz) * economy.business.valuationDays

export const treasureValue = (owned: string[]) =>
  TREASURES.filter((item) => owned.includes(item.id)).reduce((sum, item) => sum + item.price, 0)

export const gearValue = (gear: GearId[]) =>
  GEAR.filter((item) => gear.includes(item.id)).reduce((sum, item) => sum + item.price, 0)

/** Món sắm tính đủ giá mua, để sắm nhà xe không làm lùi mục tiêu tài sản. */
export const netWorth = (money: number, debt: number, career: CareerState) =>
  money + gearValue(career.gear) + treasureValue(career.treasures) + companyValue(career.biz) - debt

/** Điểm chuyến từ 0 tới 1: bán đủ mục tiêu của vùng là trọn điểm. */
export const tripScore = (revenue: number, zone: CareerZone) => Math.min(1, revenue / economy.brand.zoneTarget[zone])

/** Trong mấy lượt gần nhất có bao nhiêu lượt ở vùng này, tính cả lượt này. */
export const sameZoneDives = ({ pastZones, diveZone }: CareerState) => 1 + pastZones.filter((zone) => zone === diveZone).length

/** Lặn mãi một vùng thì khách ngán. */
export function repeatMult(career: CareerState) {
  const steps = economy.brand.repeatMult
  return steps[Math.min(sameZoneDives(career), steps.length) - 1]
}

/** Vùng càng khó thì trần càng cao, để lặn mãi bãi cạn không giàu nhanh bằng Vịnh Sương. */
export function brandMult(career: CareerState) {
  const { min, maxByZone } = economy.brand
  const score = tripScore(career.diveRevenue, career.diveZone)
  return (min + (maxByZone[career.diveZone] - min) * score) * repeatMult(career) + orderBrandAdd(career)
}

// --- Chợ ---

export function rollMarket(random: () => number = Math.random): CareerState['market'] {
  const { multMin, multMax } = economy.market
  const roll = () => Math.round((multMin + (multMax - multMin) * random()) * 100) / 100
  return Object.fromEntries(SPECIES_IDS.map((id) => [id, roll()]))
}

function priceInMarket({ species, weightKg, damaged }: CareerCatch, career: CareerState, isBulk: boolean) {
  const { damagedMult, bulkMult, repMax, repBonusMax } = economy.market
  const repBonus = (Math.min(career.reputation, repMax) / repMax) * repBonusMax
  const fresh = weightKg * speciesData.species[species].pricePerKg * (career.market[species] ?? 1) * (1 + repBonus)
  return Math.round((fresh * (damaged ? damagedMult : 1) * (isBulk ? bulkMult : 1)) / 1000) * 1000
}

/** Chưa tính phạt ngất, vì saleMult nằm ở GameState. */
export function quoteBag(bag: CareerCatch[], career: CareerState): { lines: SaleLine[]; total: number } {
  const sold = { ...career.soldToday }
  const lines = bag.map((item) => {
    const count = (sold[item.species] ?? 0) + 1
    sold[item.species] = count
    const isBulk = count > economy.market.bulkFreeCount
    return { item, isBulk, amount: priceInMarket(item, career, isBulk) }
  })
  return { lines, total: lines.reduce((sum, line) => sum + line.amount, 0) }
}

// --- Chặng và hợp đồng ---

export function meetsContract(bag: CareerCatch[], { species, minKg, allowDamaged, count }: Contract) {
  const fits = bag.filter((item) => item.species === species && item.weightKg >= minKg && (allowDamaged || !item.damaged))
  return fits.length >= count
}

/** chặng cao nhất đạt được lúc này, không bao giờ thấp hơn career.chapter */
export function reachedChapter(money: number, debt: number, career: CareerState): ChapterId {
  const worth = netWorth(money, debt, career)
  const isReached = ({ id, debtPaid, netWorth: target, gear = [] }: Chapter) =>
    (!debtPaid || debt === 0) &&
    gear.every((item) => career.gear.includes(item)) &&
    worth >= (target ?? -Infinity) &&
    (career.contractsDone.includes(id) || !CONTRACTS.some((contract) => contract.chapter === id))
  let rank = chapterRank(career.chapter)
  while (rank + 1 < CHAPTERS.length && isReached(CHAPTERS[rank + 1])) rank++
  return CHAPTERS[rank].id
}

/** hợp đồng của chặng kế tiếp nếu đang mở và chưa xong */
export function openContract({ chapter, contractsDone }: CareerState): Contract | null {
  const next = CHAPTERS[chapterRank(chapter) + 1]
  const contract = CONTRACTS.find((item) => item.chapter === next?.id)
  return contract && !contractsDone.includes(contract.chapter) ? contract : null
}

// --- Đồ nghề ---

/** Món được tặng ngay khi đủ điều kiện. */
export const dueGifts = (career: CareerState) =>
  GEAR.filter((item) => item.gift && !career.gear.includes(item.id) && !missingRequirement(item.requires, career)).map(({ id }) => id)

/** Món sắm được tặng khi lên chặng. */
export const dueTreasures = (career: CareerState) =>
  TREASURES.filter(({ id, gift, chapter }) => gift && !career.treasures.includes(id) && !missingRequirement({ chapter }, career)).map(({ id }) => id)

/** số đồ nghề đang dùng, engine đọc */
export function diveStats(gear: GearId[]) {
  const effects = GEAR.filter((item) => gear.includes(item.id)).map((item) => item.effect)
  const best = (key: 'airMaxSec' | 'bagKg' | 'swimSpeed' | 'tankAirMult' | 'shiftTimeSec') => Math.max(...effects.map((effect) => effect[key] ?? 0))
  const hasTank = GEAR.some((item) => item.group === 'tank' && item.tier > 0 && gear.includes(item.id))
  const airMaxSec = best('airMaxSec') * (hasTank ? best('tankAirMult') || 1 : 1)
  const pinchMult = effects.find((effect) => effect.pinchMult !== undefined)?.pinchMult ?? 1
  return {
    airMaxSec,
    hasTank,
    bagKg: best('bagKg'),
    swimSpeed: best('swimSpeed'),
    hasLure: effects.some((effect) => effect.canLure),
    hasLight: effects.some((effect) => effect.lightRangeM !== undefined),
    clearVision: effects.some((effect) => effect.clearVision),
    shiftTimeSec: best('shiftTimeSec'),
    pinchAirLossSec: pinchLoss(economy.airPenalty.crab, airMaxSec) * pinchMult,
  }
}
