import data from './data/poc.json' with { type: 'json' }
import fullData from './data/species.json' with { type: 'json' }
import type { CatchItem, GameState, SpeciesId, UpgradeId } from './types.ts'

export const REEF = data.zone
export const DIVE = data.dive
export const PLAYER = data.player
export const FJORD = data.stretch.zone_fjord_preview
export const [LOW_OXYGEN, CRITICAL_OXYGEN] = DIVE.warnAt

export const SPECIES = {
  top_shell: data.species.top_shell,
  green_lobster: data.species.green_lobster,
  blue_crab: { ...fullData.species.blue_crab, name: fullData.species.blue_crab.nameVi, count: fullData.species.blue_crab.countPerDive.zone_reef },
  ornate_lobster: { ...fullData.species.ornate_lobster, name: fullData.species.ornate_lobster.nameVi, count: fullData.species.ornate_lobster.countPerDive.zone_wall },
  king_crab: FJORD.king_crab,
}

/** Loài nằm trong hang, phải dụ ra bằng que */
export const needsLure = (species: SpeciesId) => SPECIES[species].catchType === 'lure'

interface Upgrade {
  id: UpgradeId
  name: string
  price: number
  effect: { swimSpeed?: number; bagKg?: number; canLure?: boolean; clearVision?: boolean }
  /** không bán, tự được tặng khi đủ requires */
  gift?: boolean
  requires?: UpgradeId[]
}

export const UPGRADES = data.upgrades as Upgrade[]

/** Số đồ nghề của demo: tay không cộng với món đã có. */
export function demoStats(upgrades: UpgradeId[]) {
  const effects = UPGRADES.filter((item) => upgrades.includes(item.id)).map((item) => item.effect)
  return {
    swimSpeed: Math.max(data.player.swimSpeed, ...effects.map((effect) => effect.swimSpeed ?? 0)),
    bagKg: Math.max(data.player.bagKg, ...effects.map((effect) => effect.bagKg ?? 0)),
    hasLure: effects.some((effect) => effect.canLure),
    clearVision: effects.some((effect) => effect.clearVision),
  }
}

/** Ca lặn nín thở của demo: hai ngày đầu ngắn để học nhanh. */
export const demoShiftSec = (day: number) => (day <= 2 ? data.firstDay.shiftTimeSecFirst2Dives : DIVE.shiftTimeSec)

/** Tiền cứu khi ngất. Chưa mua nổi kính thì ông Tư không lấy. */
export const rescueFee = (owned: string[]) => (owned.includes('mask_old') ? DIVE.blackoutFee : 0)

/** Cua kẹp: mất số giây cố định, hoặc một phần bình nếu bình lớn. */
export const pinchLoss = ({ sec, ratio }: { sec: number; ratio: number }, airMaxSec: number) => Math.max(sec, ratio * airMaxSec)

/** Cân nặng ngẫu nhiên, lệch về con nhỏ. */
export function rollWeight(species: SpeciesId, random = Math.random) {
  const { kgMin, kgMax } = SPECIES[species]
  const kg = kgMin + (kgMax - kgMin) * random() ** 1.6
  return Math.round(kg * 100) / 100
}

const pricePerKg = (item: CatchItem) =>
  SPECIES[item.species].pricePerKg * (item.damaged ? SPECIES.green_lobster.damagedMult : 1)

/** Làm tròn tới 1.000đ. */
export function priceOf(item: CatchItem) {
  return Math.round((pricePerKg(item) * item.weightKg) / 1000) * 1000
}

export function bagWeight(bag: CatchItem[]) {
  return bag.reduce((sum, item) => sum + item.weightKg, 0)
}

export function bagValue(bag: CatchItem[], valueOf = priceOf) {
  return bag.reduce((sum, item) => sum + valueOf(item), 0)
}

/** Bỏ dần con rẻ nhất theo kg cho tới khi vừa túi. null khi không đáng đổi. valueOf là giá bán hôm nay. */
export function fitIntoBag(bag: CatchItem[], item: CatchItem, capacityKg: number, valueOf = priceOf) {
  const limit = capacityKg + 1e-6
  const perKg = (old: CatchItem) => valueOf(old) / old.weightKg
  const kept = [...bag].sort((a, b) => perKg(b) - perKg(a))
  while (kept.length > 0 && bagWeight(kept) + item.weightKg > limit) kept.pop()
  const next = bag.filter((old) => kept.includes(old)).concat(item)
  const isWorthIt = bagWeight(next) <= limit && bagValue(next, valueOf) > bagValue(bag, valueOf)
  return isWorthIt ? next : null
}

/** Thanh góc nhìn trong màn Tạm dừng, độ ngang ở màn 16:9. */
export const FOV = { min: 75, max: 110, normal: 100 }

export function initialState(): GameState {
  return {
    zone: 'zone_reef',
    phase: 'loading',
    money: PLAYER.startCash,
    debt: PLAYER.startDebt,
    day: 1,
    totalEarned: 0,
    oxygen: DIVE.airMaxSec,
    oxygenMax: DIVE.airMaxSec,
    depth: 0,
    shiftLeft: DIVE.shiftTimeSec,
    bag: [],
    bagCapacityKg: PLAYER.bagKg,
    upgrades: [],
    saleMult: 1,
    prompt: null,
    grabProgress: null,
    alert: null,
    action: null,
    boatBearing: null,
    lightOn: false,
    view: 'first',
    autoView: true,
    quality: 'medium',
    muted: false,
    fov: FOV.normal,
    cameraShake: true,
    bareEyeBlur: true,
  }
}
