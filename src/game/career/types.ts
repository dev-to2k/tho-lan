// Hợp đồng dữ liệu của bản đầy đủ: đồ nghề, làm ăn, 8 chặng. Demo không dùng các kiểu này.
import type { CatchItem, SpeciesId, ZoneId } from '../types.ts'

// Ghẹ xanh và tôm hùm bông vào types.ts chung cùng PR của đội con vật.
export type CareerSpecies = SpeciesId | 'ornate_lobster' | 'blue_crab'
export type CareerZone = ZoneId
export type CareerCatch = Omit<CatchItem, 'species'> & { species: CareerSpecies }

export type GearId =
  | 'mask_none' | 'mask_old'
  | 'tank_none' | 'tank_small' | 'tank_big' | 'tank_twin'
  | 'suit_none' | 'suit_wet' | 'suit_dry'
  | 'bag_none' | 'bag_net' | 'bag_crate' | 'bag_lift'
  | 'fins_none' | 'fins_basic' | 'fins_pro'
  | 'tool_lure' | 'tool_gloves' | 'tool_light'
  | 'boat_basket' | 'boat_fix_1' | 'boat_fix_2' | 'boat_wood'
export type GearGroup = 'mask' | 'tank' | 'suit' | 'bag' | 'fins' | 'tool' | 'boat' | 'boat_repair'
export type BizId = 'biz_diver' | 'biz_cage' | 'biz_depot' | 'biz_fleet' | 'biz_plant' | 'biz_chain' | 'biz_export'
export type ChapterId = 'ch0' | 'ch1' | 'ch2' | 'ch3' | 'ch4' | 'ch5' | 'ch6' | 'ch7'

export interface Requires {
  gear?: GearId[]
  chapter?: ChapterId
}

export interface Gear {
  id: GearId
  group: GearGroup
  tier: number
  name: string
  price: number
  launch: boolean
  effect: {
    airMaxSec?: number
    refillAtSurface?: boolean
    bagKg?: number
    swimSpeed?: number
    lightRangeM?: number
    canLure?: boolean
    clearVision?: boolean
    /** ca lặn nín thở dài bao lâu, theo đồ mặc */
    shiftTimeSec?: number
    warmth?: number
    pinchMult?: number
    tankAirMult?: number
    unlocksZone?: CareerZone
  }
  requires: Requires
  /** không bán, tự được tặng khi đủ requires */
  gift?: { from: string }
}

/** Món sắm cho đời sống: nhà, xe, tàu chơi. Không đổi số lặn hay tiền làm ăn. */
export interface Treasure {
  id: string
  group: 'kit' | 'vessel' | 'home' | 'daily' | 'estate'
  name: string
  chapter: ChapterId
  price: number
  /** một câu nói món này là gì với Bảy */
  line: string
  launch: boolean
  /** không bán, tự có khi lên tới chapter */
  gift?: boolean
}

export interface Business {
  id: BizId
  name: string
  basePrice: number
  growth: number
  maxLevel: number
  incomePerDay: number
  costPerDay: number
  requires: Requires
}

export interface Contract {
  chapter: ChapterId
  zone: CareerZone
  species: CareerSpecies
  count: number
  minKg: number
  allowDamaged: boolean
  brief: string
}

export interface Chapter {
  id: ChapterId
  name: string
  netWorth: number | null
  /** món phải có mới lên chặng */
  gear?: GearId[]
  debtPaid: boolean
}

export type OrderBonus =
  | { kind: 'no_damage' | 'air_left' | 'extra'; cash: number }
  | { kind: 'count'; species: CareerSpecies; count: number; cash: number }

/** Đơn đã nhận ở bảng, cùng hình với day.json. */
export interface Order {
  zone: CareerZone
  main: { species: CareerSpecies; count: number; cash: number }
  bonus: OrderBonus | null
  /** ngày tập: ca lặn ngắn hơn đồ đang mặc */
  shiftTimeSec?: number
  /** ngày tập: giá chợ giữ mức thường để chắc chắn đủ tiền */
  marketMult?: number
}

export interface OrderResult {
  main: boolean
  bonus: boolean
}

/** Phần riêng của bản đầy đủ. Tiền, nợ, ngày, túi hàng vẫn ở GameState. */
export interface CareerState {
  /** bản đầy đủ đang bật (mở trang với ?full=1) */
  active: boolean
  chapter: ChapterId
  gear: GearId[]
  /** món đã sắm, theo ID trong treasures.json */
  treasures: string[]
  /** số cấp đã mua của từng cơ sở */
  biz: Record<BizId, number>
  reputation: number
  /** hệ số giá chợ hôm nay của từng loài */
  market: Partial<Record<CareerSpecies, number>>
  /** số con đã bán hôm nay, để tính bán dồn */
  soldToday: Partial<Record<CareerSpecies, number>>
  /** tiền bán thực nhận của lượt vừa lặn, tính điểm thương hiệu */
  diveRevenue: number
  diveZone: CareerZone
  /** vùng của mấy lượt ngay trước lượt này, để tính khách ngán */
  pastZones: CareerZone[]
  blackedOut: boolean
  /** hợp đồng đã xong, ghi theo chặng nó mở */
  contractsDone: ChapterId[]
  /** đơn đang làm, null khi chưa nhận */
  order: Order | null
  /** chấm lúc lên thuyền, null khi chưa lặn xong */
  orderResult: OrderResult | null
  /** tiền thưởng đã trả, mỗi đơn một lần */
  orderPaid: boolean
  /** đơn khó hay dễ theo từng vùng, từ 1 tới 4 */
  orderLevel: Record<CareerZone, number>
  lastOrderSpecies: Partial<Record<CareerZone, CareerSpecies>>
  /** báo cáo của ngày vừa qua, null khi chưa qua ngày nào */
  lastPayout: { amount: number; brand: number } | null
}

/** Mua được hay không, kèm lý do để hiện lên nút. */
export type Offer =
  | { kind: 'owned' }
  | { kind: 'ready'; price: number }
  | { kind: 'poor'; price: number; missing: number }
  | { kind: 'locked'; price: number; reason: string }

export interface SaleLine {
  item: CareerCatch
  amount: number
  isBulk: boolean
}
