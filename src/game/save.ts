import type { CatchItem, UpgradeId } from './types.ts'
import type { CareerCatch, CareerState, CareerZone, GearId } from './career/types.ts'
import { demoStats, FOV, SPECIES, UPGRADES } from './balance.ts'
import { BUSINESSES, CHAPTERS, CONTRACTS, GEAR, initialCareer, SPECIES_IDS, TREASURES, ZONE_NAMES } from './career/rules.ts'
import { isDayMode } from './mode.ts'
import { createStore, getState, setState } from './store.ts'

const SAVE_KEY = 'tho-lan.save'
const CAREER_KEY = 'tho-lan.full'
const SETTINGS_KEY = 'tho-lan.settings'
const SAVE_VERSION = 1

/** Chỗ đứng và hướng nhìn: x, y, z, yaw, pitch */
export type DiverPose = [number, number, number, number, number]

/** Lượt lặn đang dở. */
export interface SavedDive {
  oxygen: number
  shiftLeft: number
  pose: DiverPose
}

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
  /** hôm nay đã lặn; save cũ không có */
  dived?: boolean
  dive?: SavedDive | null
}

interface CareerSave {
  version: number
  money: number
  debt: number
  day: number
  totalEarned: number
  saleMult: number
  bag: CareerCatch[]
  diving: boolean
  /** lúc lưu đang ở bờ, chưa ra khơi */
  ashore: boolean
  dive?: SavedDive | null
  career: Omit<CareerState, 'active'>
}

// Link artifact không truyền tham số sau dấu hỏi, chỉ giữ phần sau dấu thăng
const isFullPage = () => {
  const { search = '', hash = '' } = globalThis.location ?? {}
  return new URLSearchParams(search).get('full') === '1' || hash === '#full' || isDayMode
}

/** Nằm ở đây, không ở career.ts, để hai file không import vòng. Giao diện dùng getCareer, useCareer. */
export const careerStore = createStore<CareerState>({ ...initialCareer(), active: isFullPage() })

/** Cờ của lượt chơi, không lưu nguyên văn. */
export const session = {
  /** hôm nay đã xuống nước */
  hasDived: false,
  /** đang ở cảnh thử của startBay */
  isTrial: false,
  /** lặn tiếp từ bản lưu thì engine vào đúng chỗ, đúng hơi này; giữ tới lượt lặn mới */
  resume: null as SavedDive | null,
  /** engine gắn vào; null khi chưa dựng xong vùng đang lặn */
  readPose: () => null as DiverPose | null,
}

/** Gọi trước mỗi lượt lặn mới. */
export function forgetDive() {
  session.hasDived = false
  session.resume = null
}

export const isCareer = () => careerStore.getState().active && !session.isTrial

/** Cảnh thử Vịnh Sương: không lưu, không bán. Ở bản đầy đủ vịnh là vùng thật. */
export const isTrialBay = () => getState().zone === 'zone_fjord' && !isCareer()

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

const previous = (key: string) => `${key}.prev`

/** Ghi ván chơi, bản đang dùng được lùi thành bản trước. */
function writeSave(key: string, data: unknown, isValid: (value: unknown) => boolean) {
  const current = readKey(key)
  if (isValid(current)) writeKey(previous(key), current)
  writeKey(key, data)
}

/** Bản mới hỏng thì lấy bản trước. */
function readNewest<T>(key: string, isValid: (value: unknown) => value is T) {
  return [readKey(key), readKey(previous(key))].find(isValid) ?? null
}

const currentDive = (diving: boolean): SavedDive | null => {
  if (!diving) return null
  const pose = session.readPose()
  const { oxygen, shiftLeft } = getState()
  return pose ? { oxygen, shiftLeft, pose } : session.resume
}

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const isUpgrade = (id: unknown) => UPGRADES.some((item) => item.id === id)

function isCatchItem(value: unknown) {
  const item = value as CatchItem | null
  return !!item && Object.hasOwn(SPECIES, item.species) && isAmount(item.weightKg)
}

function isDive(value: SavedDive | null | undefined) {
  if (!value) return true
  const isPose = Array.isArray(value.pose) && value.pose.length === 5 && value.pose.every(Number.isFinite)
  return isAmount(value.oxygen) && isAmount(value.shiftLeft) && isPose
}

function isSave(value: unknown): value is SaveData {
  const data = value as SaveData | null
  if (!data || data.version !== SAVE_VERSION) return false
  if (![data.money, data.debt, data.day, data.totalEarned, data.saleMult].every(isAmount)) return false
  if (!Array.isArray(data.bag) || !Array.isArray(data.upgrades)) return false
  return isDive(data.dive) && data.bag.every(isCatchItem) && data.upgrades.every(isUpgrade)
}

// --- Bản đầy đủ ---

const isIndex = (value: unknown) => isAmount(value) && Number.isInteger(value)
const isGear = (id: unknown) => GEAR.some((item) => item.id === id)
const isContract = (id: unknown) => CONTRACTS.some((item) => item.chapter === id)

function isCareerCatch(value: unknown) {
  const item = value as CareerCatch | null
  return !!item && SPECIES_IDS.includes(item.species) && isAmount(item.weightKg) && typeof item.damaged === 'boolean'
}

/** Bảng số theo loài: market và soldToday. */
const isSpeciesTable = (value: unknown) =>
  !!value &&
  typeof value === 'object' &&
  Object.entries(value).every(([id, amount]) => SPECIES_IDS.some((known) => known === id) && isAmount(amount))

/** Bản lưu trước khi có đơn hàng thì chưa có các trường này. */
function isOrderData({ order, orderLevel }: CareerState) {
  const isKnown = (id: unknown) => SPECIES_IDS.some((known) => known === id)
  const isOrder = !order || (Object.hasOwn(ZONE_NAMES, order.zone) && isKnown(order.main?.species) && isAmount(order.main.cash))
  return isOrder && (orderLevel === undefined || Object.keys(ZONE_NAMES).every((zone) => isIndex(orderLevel[zone as CareerZone])))
}

const isPayout = (value: CareerState['lastPayout'] | undefined) =>
  value === null || (!!value && isAmount(value.amount) && isAmount(value.brand))

function isCareerData(value: unknown) {
  const data = value as CareerState | null
  if (!data || !CHAPTERS.some((item) => item.id === data.chapter) || !Object.hasOwn(ZONE_NAMES, data.diveZone)) return false
  if (!Array.isArray(data.gear) || !data.gear.every(isGear)) return false
  if (!Array.isArray(data.contractsDone) || !data.contractsDone.every(isContract)) return false
  if (!data.biz || !BUSINESSES.every(({ id, maxLevel }) => isIndex(data.biz[id]) && data.biz[id] <= maxLevel)) return false
  // bản lưu đầu tiên chưa có pastZones, loadCareer tự bù
  if (data.pastZones !== undefined && !(Array.isArray(data.pastZones) && data.pastZones.every((id) => Object.hasOwn(ZONE_NAMES, id)))) return false
  if (!isAmount(data.reputation) || !isAmount(data.diveRevenue) || typeof data.blackedOut !== 'boolean') return false
  if (!isOrderData(data)) return false
  return isSpeciesTable(data.market) && isSpeciesTable(data.soldToday) && isPayout(data.lastPayout)
}

function isCareerSave(value: unknown): value is CareerSave {
  const data = value as CareerSave | null
  if (!data || data.version !== SAVE_VERSION) return false
  if (![data.money, data.debt, data.totalEarned, data.saleMult].every(isAmount) || !isIndex(data.day)) return false
  return isDive(data.dive) && Array.isArray(data.bag) && data.bag.every(isCareerCatch) && isCareerData(data.career)
}

/** Bản lưu từ thời còn nợ: kính, túi 4 kg và que lúc đó có sẵn. */
function withOldKit(data: SaveData): SaveData {
  if (data.debt === 0) return data
  return { ...data, upgrades: [...new Set<UpgradeId>([...data.upgrades, 'mask_old', 'bag_net', 'tool_lure'])] }
}

/** Ván demo chơi tiếp được ở bản đầy đủ: giữ tiền, nợ, ngày, túi; món đã mua thành đồ nghề cùng ID. */
function fromDemoSave({ upgrades, dived: _dived, ...data }: SaveData): CareerSave {
  const { active: _, ...career } = initialCareer()
  return { ...data, diving: false, dive: null, ashore: true, career: { ...career, gear: [...career.gear, ...upgrades] } }
}

export function readCareerSave() {
  const data = readNewest(CAREER_KEY, isCareerSave)
  if (data) return data
  const demo = readNewest(SAVE_KEY, isSave)
  return demo && fromDemoSave(withOldKit(demo))
}

function saveCareer(diving: boolean) {
  const { phase, money, debt, day, totalEarned, saleMult, bag } = getState()
  const { active: _, ...career } = careerStore.getState()
  const ashore = ['market', 'blackout', 'shore', 'voyage'].includes(phase)
  const data: CareerSave = { version: SAVE_VERSION, money, debt, day, totalEarned, saleMult, bag, diving, ashore, dive: currentDive(diving), career }
  writeSave(CAREER_KEY, data, isCareerSave)
}

function loadCareer() {
  const data = readCareerSave()
  if (!data) return false
  const { active: _, ...blank } = initialCareer()
  const { money, debt, day, totalEarned, saleMult, bag } = data
  const career = { ...blank, ...data.career }
  // Danh mục còn đổi: món không còn nữa thì bỏ, không làm hỏng cả bản lưu
  career.treasures = TREASURES.map(({ id }) => id).filter((id) => career.treasures.includes(id))
  // Bộ đồ ban đầu có thể đổi giữa các bản: thiếu món nào thì bù, không thì hơi và túi bằng 0
  // Bản lưu trước khi có kính: người đó vẫn nhìn rõ như cũ
  const hadMask: GearId[] = career.gear.includes('mask_none') ? [] : ['mask_old']
  const gear = [...new Set([...initialCareer().gear, ...career.gear, ...hadMask])]
  careerStore.setState({ ...career, gear })
  // types.ts chung chưa có ghẹ xanh
  setState({ zone: career.diveZone, money, debt, day, totalEarned, saleMult, bag: bag as CatchItem[] })
  writeKey(CAREER_KEY, { ...data, career: { ...career, gear } })
  return true
}

// --- Dùng chung ---

/** Đã lên bờ rồi mới tắt trang: chơi tiếp là sang ngày mới. Đang lặn dở thì giữ nguyên để lặn tiếp. */
function settleDay(data: SaveData): SaveData {
  return !data.diving && data.dived ? { ...data, dived: false, day: data.day + 1 } : data
}

function readDemoSave() {
  const data = readNewest(SAVE_KEY, isSave)
  return data && settleDay(withOldKit(data))
}

export function readSave() {
  if (isCareer()) return readCareerSave()
  return readDemoSave()
}

/** false khi trình duyệt chặn lưu trữ (ẩn danh, iframe). */
export function canSave() {
  return writeKey('tho-lan.test', 1)
}

/** Cảnh thử Vịnh Sương không đụng tới ván chính. */
export function save(diving = false) {
  if (isTrialBay()) return
  if (isCareer()) return saveCareer(diving)
  const { money, debt, day, totalEarned, saleMult, bag, upgrades } = getState()
  const data: SaveData = { version: SAVE_VERSION, money, debt, day, totalEarned, saleMult, bag, upgrades, diving, dived: session.hasDived, dive: currentDive(diving) }
  writeSave(SAVE_KEY, data, isSave)
}

/** Gọi trước khi ván mới ghi đè: bản lưu đọc không được thì giữ một bản sao. */
export function backupUnreadable() {
  const key = isCareer() ? CAREER_KEY : SAVE_KEY
  const data = readKey(key)
  if (isCareer() ? isCareerSave(data) : isSave(data)) return
  try {
    const raw = localStorage.getItem(key)
    if (raw) localStorage.setItem(`${key}.bak`, raw)
  } catch {
    // trình duyệt chặn lưu thì không có gì để giữ
  }
}

/** Báo khi tab khác vừa ghi ván này. */
export function onSavedElsewhere(listener: () => void) {
  globalThis.addEventListener?.('storage', ({ key }) => {
    if (key === (isCareer() ? CAREER_KEY : SAVE_KEY)) listener()
  })
}

/** Save hỏng hoặc khác phiên bản thì bỏ qua, trả về false. */
export function load() {
  if (isCareer()) return loadCareer()
  const data = readDemoSave()
  if (!data) return false
  const { money, debt, day, totalEarned, saleMult, bag, upgrades } = data
  setState({ zone: 'zone_reef', money, debt, day, totalEarned, saleMult, bag, upgrades, bagCapacityKg: demoStats(upgrades).bagKg })
  writeKey(SAVE_KEY, data)
  return true
}

/** Các lựa chọn của người chơi, giữ nguyên khi đổi ván hay về màn hình chính. */
export function pickSettings() {
  const { quality, muted, view, autoView, fov, cameraShake, bareEyeBlur } = getState()
  return { quality, muted, view, autoView, fov, cameraShake, bareEyeBlur }
}

export function saveSettings() {
  writeKey(SETTINGS_KEY, pickSettings())
}

/** Gọi một lần lúc khởi động. Trả về true nếu người chơi từng tự chọn chất lượng. */
export function loadSettings() {
  const data = readKey(SETTINGS_KEY) as Partial<ReturnType<typeof pickSettings>> | null
  if (!data) return false
  const quality = (['low', 'medium', 'high'] as const).find((value) => value === data.quality)
  setState({ quality: quality ?? getState().quality, muted: data.muted === true })
  setState({ view: data.view === 'third' ? 'third' : 'first', autoView: data.autoView !== false })
  const isFov = isAmount(data.fov) && data.fov! >= FOV.min && data.fov! <= FOV.max
  setState({ fov: isFov ? data.fov : FOV.normal, cameraShake: data.cameraShake !== false, bareEyeBlur: data.bareEyeBlur !== false })
  return quality !== undefined
}
