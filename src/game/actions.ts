import type { Phase, Quality, SpeciesId, UpgradeId } from './types.ts'
import { bagValue, DIVE, fitIntoBag, FJORD, initialState, PLAYER, UPGRADES } from './balance.ts'
import { careerSaleAmount, checkContract, diveSetup, getCareer, sail, sellCareerBag, setCareer, startCareer } from './career/career.ts'
import { diveStats } from './career/rules.ts'
import { isCareer, isTrialBay, load, readCareerSave, save, saveSettings, session } from './save.ts'
import { getDay, loadDay, phaseAfterDive, startMorning } from './day.ts'
import { emit, getState, setState, subscribe } from './store.ts'

export { canSave, load, loadSettings, readSave, save } from './save.ts'

const CLEAR_TARGET = { prompt: null, grabProgress: null, action: null, alert: null }
const FRESH_DIVE = { oxygen: DIVE.airMaxSec, oxygenMax: DIVE.airMaxSec, shiftLeft: DIVE.shiftTimeSec, depth: 0 }

let phaseBeforePause: Phase = 'surface'

export function formatMoney(amount: number) {
  const digits = Math.round(amount).toFixed(0)
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ'
}

export const formatKg = (kg: number) => kg.toFixed(1).replace('.', ',')

export function isPlaying() {
  const { phase } = getState()
  return phase === 'surface' || phase === 'diving' || phase === 'shore'
}

/** Đã xuống nước hôm nay, bỏ về lúc này là mất hàng. */
export const isMidDive = () => session.hasDived && !isTrialBay()

// Lần đầu chìm xuống trong ngày thì ghi cờ vào save, dù phase do ai đổi.
subscribe(() => {
  if (session.hasDived || getState().phase !== 'diving' || isTrialBay()) return
  session.hasDived = true
  save(true)
})

// --- Lặn và bắt ---

/** Túi chật thì đổi con rẻ lấy con mới. Trả về false khi túi đầy và không đáng đổi. */
export function addCatch(species: SpeciesId, weightKg: number, damaged = false) {
  const { bag, bagCapacityKg } = getState()
  const item = { id: Date.now() + Math.random(), species, weightKg, damaged }
  const next = fitIntoBag(bag, item, bagCapacityKg)
  if (!next) return false
  setState({ bag: next })
  emit({ type: 'caught', item })
  return true
}

/** Gọi khi đầu chìm xuống nước. */
export function startDive() {
  if (getState().phase !== 'surface') return
  setState({ phase: 'diving' })
}

export function refillAtBoat() {
  setState({ oxygen: getState().oxygenMax })
}

export function swimSpeed() {
  if (isCareer()) return diveStats(getCareer().gear).swimSpeed
  const { upgrades } = getState()
  const speeds = UPGRADES.filter((item) => upgrades.includes(item.id)).map((item) => item.effect.swimSpeed)
  return Math.max(PLAYER.swimSpeed, ...speeds)
}

export function toggleLight() {
  setState({ lightOn: !getState().lightOn })
}

export function toggleView() {
  setState({ view: getState().view === 'first' ? 'third' : 'first' })
  saveSettings()
}

export function toggleAutoView() {
  setState({ autoView: !getState().autoView })
  saveSettings()
}

/** Ngất: giữ đủ con nhưng lượt này bán nửa giá và trả phí cứu. */
export function handleBlackout() {
  const { phase, money, bag } = getState()
  if (phase !== 'diving') return
  setState({ phase: 'blackout', oxygen: 0, lightOn: false, ...CLEAR_TARGET })
  const saleMult = bag.length > 0 ? DIVE.blackoutSaleMult : 1
  if (!isTrialBay()) setState({ saleMult, money: Math.max(0, money - DIVE.blackoutFee) })
  if (isCareer()) setCareer({ blackedOut: true })
  save()
  emit({ type: 'blackout' })
}

// --- Trên thuyền ---

/** Lên thuyền, cũng là bước kế sau khi ngất. Cảnh thử Vịnh Sương thì về màn hình chính. */
export function finishDive() {
  const { phase } = getState()
  if (!isPlaying() && phase !== 'blackout') return
  if (isTrialBay()) return backToTitle()
  setState({ phase: getDay().active ? phaseAfterDive(phase === 'blackout') : 'market', lightOn: false, ...CLEAR_TARGET })
  refillAtBoat()
  if (isCareer()) checkContract()
  save()
}

export function saleAmount() {
  if (isCareer()) return careerSaleAmount()
  return Math.round(bagValue(getState().bag) * getState().saleMult)
}

export function sellAll() {
  if (isCareer()) return sellCareerBag()
  const { money, totalEarned } = getState()
  const amount = saleAmount()
  if (amount === 0) return 0
  setState({ bag: [], saleMult: 1, money: money + amount, totalEarned: totalEarned + amount })
  save()
  emit({ type: 'sold', amount })
  return amount
}

export function buyUpgrade(id: UpgradeId) {
  const { money, upgrades } = getState()
  const item = UPGRADES.find((upgrade) => upgrade.id === id)
  if (!item || upgrades.includes(id) || money < item.price) return false
  setState({ money: money - item.price, upgrades: [...upgrades, id] })
  save()
  emit({ type: 'upgraded', id })
  return true
}

/** Ngày bắt đầu trên bến ở bản #ngay, ngay dưới nước ở demo. */
const startPhase = (): Phase => (getDay().active ? 'shore' : 'surface')

/** Rời thuyền: sang ngày nếu hôm nay đã lặn. Hàng của lượt ngất phải bán trước, để không kéo giá hàng mới.
 * Engine rải lại sinh vật khi `day` đổi. */
export function newDay() {
  if (isCareer()) return sailAgain()
  const { day, saleMult } = getState()
  if (saleMult < 1) sellAll()
  setState({ phase: startPhase(), day: session.hasDived ? day + 1 : day, ...FRESH_DIVE })
  session.hasDived = false
  save()
}

/** Ra lại vùng hôm qua, không đủ tiền chuyến thì về Bãi Rạn. */
function sailAgain() {
  if (!sail(getCareer().diveZone)) sail('zone_reef')
}

// --- Màn hình ---

export function newGame() {
  const { quality, muted } = getState()
  session.hasDived = false
  session.isTrial = false
  const fresh = isCareer() ? startCareer() : {}
  setState({ ...initialState(), quality, muted, ...fresh, phase: startPhase() })
  startMorning()
  save()
}

/** Không có save dùng được thì thành ván mới. */
export function continueGame() {
  session.isTrial = false
  if (isCareer()) return continueCareer()
  if (!load()) return newGame()
  session.hasDived = false
  loadDay()
  setState({ phase: startPhase(), ...FRESH_DIVE })
}

/** Lưu lúc ở bờ thì mở lại ở bờ, để không lặn được hai lượt trong một ngày. */
function continueCareer() {
  const saved = readCareerSave()
  if (!saved || !load()) return newGame()
  session.hasDived = false
  setState({ phase: saved.ashore ? 'market' : 'surface', ...diveSetup() })
}

/** Cảnh thử nước lạnh với cua hoàng đế, không lưu và không bán. */
export function startBay() {
  session.isTrial = true
  const { quality, muted } = getState()
  const air = { oxygen: FJORD.airMaxSec, oxygenMax: FJORD.airMaxSec }
  const bag = { bag: [], bagCapacityKg: FJORD.king_crab.kgMax }
  setState({ ...initialState(), quality, muted, zone: 'zone_fjord', ...air, ...bag, phase: 'diving' })
}

export function pause() {
  if (!isPlaying()) return
  phaseBeforePause = getState().phase
  setState({ phase: 'paused' })
}

export function resume() {
  if (getState().phase !== 'paused') return
  setState({ phase: phaseBeforePause })
}

/** Bỏ dở chuyến lặn: xử như tắt trang giữa chừng. */
export function backToTitle() {
  const { quality, muted } = getState()
  setState({ ...initialState(), quality, muted })
  session.isTrial = false
  load()
  setState({ phase: 'title' })
}

export function setQuality(quality: Quality) {
  setState({ quality })
  saveSettings()
}

export function toggleMute() {
  setState({ muted: !getState().muted })
  saveSettings()
}
