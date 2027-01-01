import type { CatchItem, Phase, Quality, SpeciesId, UpgradeId } from './types.ts'
import { bagValue, demoShiftSec, demoStats, DIVE, fitIntoBag, FJORD, FOV, initialState, pinchLoss, priceOf, rescueFee, UPGRADES } from './balance.ts'
import { careerKit, careerPrice, careerSaleAmount, checkContract, checkOrder, diveSetup, getCareer, sail, sellCareerBag, setCareer, startCareer } from './career/career.ts'
import { getDay, loadDay, phaseAfterDive, startMorning } from './day.ts'
import type { SavedDive } from './save.ts'
import { backupUnreadable, forgetDive, isCareer, isTrialBay, load, onSavedElsewhere, pickSettings, readCareerSave, readDemoSave, save, saveSettings, session } from './save.ts'
import { emit, getState, setState, subscribe } from './store.ts'
import { formatNumber, locale } from '../i18n/i18n.ts'

export { canSave, load, loadSettings, readSave, save } from './save.ts'

const CLEAR_TARGET = { prompt: null, grabProgress: null, action: null, alert: null }
const freshDive = (day: number) => ({ oxygen: DIVE.airMaxSec, oxygenMax: DIVE.airMaxSec, shiftLeft: demoShiftSec(day), depth: 0 })

let phaseBeforePause: Phase = 'surface'

export function formatMoney(amount: number) {
  return Math.round(amount).toLocaleString(locale) + 'đ'
}

export const formatKg = (kg: number) => formatNumber(kg, 1)

export function isPlaying() {
  const { phase } = getState()
  return phase === 'surface' || phase === 'diving' || phase === 'shore'
}

/** Đã xuống nước hôm nay mà chưa lên bờ. */
export const isMidDive = () => session.hasDived && !isTrialBay()

const AUTOSAVE_MS = 5000
let savedAt = 0

// Lần đầu chìm xuống trong ngày thì ghi cờ vào save, dù phase do ai đổi. Sau đó cứ vài giây lưu một lần.
subscribe(() => {
  const isFirstDive = !session.hasDived && getState().phase === 'diving' && !isTrialBay()
  if (isFirstDive) session.hasDived = true
  if (isFirstDive || Date.now() - savedAt >= AUTOSAVE_MS) saveDive()
})

// --- Lặn và bắt ---

/** Túi chật thì đổi con rẻ lấy con mới. Trả về false khi túi đầy và không đáng đổi. */
export function addCatch(species: SpeciesId, weightKg: number, damaged = false) {
  const { bag, bagCapacityKg } = getState()
  const item = { id: Date.now() + Math.random(), species, weightKg, damaged }
  const next = fitIntoBag(bag, item, bagCapacityKg, catchPrice)
  if (!next) return false
  setState({ bag: next })
  saveDive()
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
  if (isCareer()) return careerKit().swimSpeed
  return demoStats(getState().upgrades).swimSpeed
}

/** Hơi của lượt này: theo đồ đã mua ở bản đầy đủ, theo vùng ở demo. */
export function breathingKit() {
  if (isCareer()) return { ...careerKit(), restsAtSurface: true }
  const { zone, day, upgrades } = getState()
  const isCold = zone === 'zone_fjord'
  const airMaxSec = isCold ? FJORD.airMaxSec : DIVE.airMaxSec
  const { hasLure, clearVision } = demoStats(upgrades)
  return {
    airMaxSec, hasTank: isCold, hasLure, hasLight: true, restsAtSurface: !isCold, shiftTimeSec: demoShiftSec(day),
    // Cảnh thử Vịnh Sương mượn đồ của người ta
    clearVision: clearVision || isCold, pinchAirLossSec: pinchLoss(FJORD.king_crab.airLoss, airMaxSec),
  }
}

/** Tiền cứu nếu ngất lúc này. */
export const currentRescueFee = () => rescueFee(isCareer() ? getCareer().gear : getState().upgrades)

export function toggleLight() {
  if (!breathingKit().hasLight) return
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
  if (!isTrialBay()) setState({ saleMult, money: Math.max(0, money - currentRescueFee()) })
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
  const { oxygen, oxygenMax } = getState()
  refillAtBoat()
  if (isCareer()) {
    checkOrder(oxygen / oxygenMax)
    checkContract()
  }
  save()
}

/** Tiền bán của một con đang ở trong túi, khớp với phiếu cân ở chợ. */
export const catchPrice = (item: CatchItem) => (isCareer() ? careerPrice(item) : priceOf(item))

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
  if (!item || item.gift || upgrades.includes(id) || money < item.price) return false
  const bought = [...upgrades, id]
  const gifts = UPGRADES.filter((gift) => gift.gift && !bought.includes(gift.id) && gift.requires?.every((need) => bought.includes(need)))
  const next = [...bought, ...gifts.map((gift) => gift.id)]
  setState({ money: money - item.price, upgrades: next, bagCapacityKg: demoStats(next).bagKg })
  save()
  emit({ type: 'upgraded', id })
  return true
}

/** Rời thuyền: sang ngày nếu hôm nay đã lặn. Hàng của lượt ngất phải bán trước, để không kéo giá hàng mới.
 * Engine rải lại sinh vật khi `day` đổi. */
export function newDay() {
  if (isCareer()) return sailAgain()
  const { day, saleMult } = getState()
  if (saleMult < 1) sellAll()
  const today = session.hasDived ? day + 1 : day
  setState({ phase: 'surface', day: today, ...freshDive(today) })
  forgetDive()
  save()
}

/** Ra lại vùng hôm qua, không đủ tiền chuyến thì về Bãi Rạn. */
function sailAgain() {
  if (!sail(getCareer().diveZone)) sail('zone_reef')
}

// --- Màn hình ---

export function newGame() {
  const settings = pickSettings()
  forgetDive()
  session.isTrial = false
  backupUnreadable()
  const fresh = isCareer() ? startCareer() : {}
  setState({ ...initialState(), ...settings, ...freshDive(1), ...fresh, phase: getDay().active ? 'shore' : 'surface' })
  startMorning(true)
  save()
}

/** Không có save dùng được thì thành ván mới. */
export function continueGame() {
  session.isTrial = false
  if (isCareer()) return continueCareer()
  const saved = readDemoSave()
  if (!saved || !load()) return newGame()
  forgetDive()
  setState({ ...freshDive(getState().day) })
  if (saved.diving) return resumeDive(saved.dive)
  // lặn xong mà không còn dưới nước là đang ở chợ: về lại chợ, bấm ngày mới thì mới sang ngày
  session.hasDived = saved.dived === true
  setState({ phase: saved.dived ? 'market' : 'surface' })
}

/** Vào lại lượt lặn dở: đúng chỗ, đúng hơi, đúng giờ ca. Bản lưu cũ không ghi các số này thì lặn lại từ thuyền. */
function resumeDive(dive?: SavedDive | null) {
  session.hasDived = true
  session.resume = dive ?? null
  // engine chưa kịp về chỗ cũ, lưu ngay lúc này sẽ ghi nhầm chỗ
  savedAt = Date.now()
  if (dive) setState({ oxygen: dive.oxygen, shiftLeft: dive.shiftLeft })
  setState({ phase: 'surface' })
}

/** Lưu lúc ở bờ thì mở lại ở bờ, để không lặn được hai lượt trong một ngày. */
function continueCareer() {
  const saved = readCareerSave()
  if (!saved || !load()) return newGame()
  forgetDive()
  setState({ ...diveSetup() })
  if (getDay().active) loadDay()
  // bản có bến: đang lặn dở theo việc đã nhận thì lặn tiếp, còn lại về bến
  const { active, job, isBack } = getDay()
  const isMidJob = saved.diving && job !== null && !isBack
  if (active && !isMidJob) return setState({ phase: 'shore' })
  if (saved.diving) return resumeDive(saved.dive)
  setState({ phase: saved.ashore ? 'market' : 'surface' })
}

/** Cảnh thử nước lạnh với cua hoàng đế, không lưu và không bán. */
export function startBay() {
  session.isTrial = true
  forgetDive()
  const settings = pickSettings()
  const air = { oxygen: FJORD.airMaxSec, oxygenMax: FJORD.airMaxSec }
  const bag = { bag: [], bagCapacityKg: FJORD.king_crab.kgMax }
  setState({ ...initialState(), ...settings, zone: 'zone_fjord', ...air, ...bag, phase: 'diving' })
}

export function pause() {
  if (!isPlaying()) return
  phaseBeforePause = getState().phase
  setState({ phase: 'paused' })
  saveDive()
}

export function resume() {
  if (getState().phase !== 'paused') return
  setState({ phase: phaseBeforePause })
}

/** Lưu lượt lặn đang dở. Gọi khi bắt được con mồi, mỗi vài giây, và lúc tab bị ẩn. */
export function saveDive() {
  const isDiving = isPlaying() || getState().phase === 'paused'
  if (!isDiving || !isMidDive()) return
  savedAt = Date.now()
  save(true)
}

/** Bỏ dở chuyến lặn: lần sau vào lại đúng chỗ này. */
export function backToTitle() {
  saveDive()
  const settings = pickSettings()
  setState({ ...initialState(), ...settings })
  session.isTrial = false
  load()
  setState({ phase: 'title' })
}

// Ván đang chơi ở tab khác: tab này về màn hình chính, không ghi gì, để số cũ không đè số mới.
onSavedElsewhere(() => {
  const { phase } = getState()
  if (phase === 'loading' || phase === 'title' || isTrialBay()) return
  forgetDive()
  setState({ ...initialState(), ...pickSettings(), phase: 'title' })
})

export function setQuality(quality: Quality) {
  setState({ quality })
  saveSettings()
}

export function toggleMute() {
  setState({ muted: !getState().muted })
  saveSettings()
}

export function setFov(fov: number) {
  setState({ fov: Math.min(FOV.max, Math.max(FOV.min, Math.round(fov))) })
  saveSettings()
}

export function setCameraShake(cameraShake: boolean) {
  setState({ cameraShake })
  saveSettings()
}

export function setBareEyeBlur(bareEyeBlur: boolean) {
  setState({ bareEyeBlur })
  saveSettings()
}
