import type { CatchItem, Quality, UpgradeId } from './types.ts'
import { DIVE, SPECIES, UPGRADES } from './balance.ts'
import { getState, setState } from './store.ts'

const SAVE_KEY = 'tho-lan.save'
const SETTINGS_KEY = 'tho-lan.settings'
const SAVE_VERSION = 1

interface SaveData {
  version: number
  money: number
  debt: number
  day: number
  totalEarned: number
  saleMult: number
  bag: CatchItem[]
  upgrades: UpgradeId[]
  /** đang dở chuyến lặn lúc lưu */
  diving: boolean
}

function readKey(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function writeKey(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isUpgrade = (id: unknown) => UPGRADES.some((item) => item.id === id)

function isCatchItem(value: unknown) {
  const item = value as CatchItem | null
  return !!item && Object.hasOwn(SPECIES, item.species) && isAmount(item.weightKg)
}

function isSave(value: unknown): value is SaveData {
  const data = value as SaveData | null
  if (!data || data.version !== SAVE_VERSION) return false
  if (![data.money, data.debt, data.day, data.totalEarned, data.saleMult].every(isAmount)) return false
  if (!Array.isArray(data.bag) || !Array.isArray(data.upgrades)) return false
  return data.bag.every(isCatchItem) && data.upgrades.every(isUpgrade)
}

/** Bỏ dở chuyến lặn thì mất hàng và trả phí cứu, để tắt trang không lợi hơn bị ngất. */
function settleAbandonedDive(data: SaveData): SaveData {
  if (!data.diving) return data
  return { ...data, diving: false, bag: [], money: Math.max(0, data.money - DIVE.blackoutFee), day: data.day + 1 }
}

export function readSave() {
  const data = readKey(SAVE_KEY)
  return isSave(data) ? settleAbandonedDive(data) : null
}

/** false khi trình duyệt chặn lưu trữ (ẩn danh, iframe). */
export function canSave() {
  return writeKey('tho-lan.test', 1)
}

/** Cảnh thử Vịnh Sương không đụng tới ván chính. */
export function save(diving = false) {
  const { zone, money, debt, day, totalEarned, saleMult, bag, upgrades } = getState()
  if (zone === 'zone_fjord') return
  const data: SaveData = { version: SAVE_VERSION, money, debt, day, totalEarned, saleMult, bag, upgrades, diving }
  writeKey(SAVE_KEY, data)
}

/** Save hỏng hoặc khác phiên bản thì bỏ qua, trả về false. */
export function load() {
  const data = readSave()
  if (!data) return false
  const { money, debt, day, totalEarned, saleMult, bag, upgrades } = data
  setState({ zone: 'zone_reef', money, debt, day, totalEarned, saleMult, bag, upgrades })
  save()
  return true
}

export function saveSettings() {
  const { quality, muted, view, autoView } = getState()
  writeKey(SETTINGS_KEY, { quality, muted, view, autoView })
}

/** Gọi một lần lúc khởi động. Trả về true nếu người chơi từng tự chọn chất lượng. */
export function loadSettings() {
  const data = readKey(SETTINGS_KEY) as { quality?: Quality; muted?: boolean; view?: string; autoView?: boolean } | null
  if (!data) return false
  const quality = (['low', 'medium', 'high'] as const).find((value) => value === data.quality)
  setState({ quality: quality ?? getState().quality, muted: data.muted === true })
  setState({ view: data.view === 'third' ? 'third' : 'first', autoView: data.autoView !== false })
  return quality !== undefined
}
