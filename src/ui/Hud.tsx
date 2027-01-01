import type { CSSProperties } from 'react'
import { bagWeight, CRITICAL_OXYGEN, LOW_OXYGEN, SPECIES } from '../game/balance.ts'
import { breathingKit, catchPrice, formatKg, formatMoney, pause, saleAmount, toggleLight, toggleView } from '../game/actions.ts'
import { useCareer } from '../game/career/career.ts'
import { dailyProfit, tripScore } from '../game/career/rules.ts'
import { useGame } from '../game/store.ts'
import { actionButton, bindStick, holdButton } from '../input/input.ts'
import { useDay } from '../game/day.ts'
import { GoalLine } from './day/GoalLine.tsx'
import { CatchPicture } from './pictures.tsx'
import { setUi, useUi } from './uiState.ts'
import { formatNumber, t } from '../i18n/i18n.ts'

const SHIFT_WARNING_SECONDS = 30

function formatTime(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function oxygenLevel(ratio: number) {
  if (ratio <= CRITICAL_OXYGEN) return 'critical'
  if (ratio <= LOW_OXYGEN) return 'low'
  return 'ok'
}

/** Kim quét từ -130 độ (hết hơi) tới 130 độ (đầy hơi). */
const SWEEP = 260

function DialPicture({ name, angle = 0 }: { name: string; angle?: number }) {
  return <img src={`./assets/ui/khung/${name}.webp`} alt="" style={{ rotate: `${angle}deg` }} />
}

function BoatNeedle() {
  const bearing = useGame((state) => state.boatBearing && Math.round((state.boatBearing * 180) / Math.PI))
  if (bearing === null) return null
  return <DialPicture name="mui-ten" angle={bearing} />
}

/** Đồng hồ hơi bằng đồng: cung màu vơi dần theo hơi, sắp hết thì cả mặt chuyển đỏ. */
function AirGauge() {
  const ratio = useGame((state) => Math.round((state.oxygen / state.oxygenMax) * 200) / 200)
  const seconds = useGame((state) => Math.ceil(state.oxygen))
  const depth = useGame((state) => formatKg(state.depth))
  const level = oxygenLevel(ratio)
  return (
    <div className="dial" data-level={level}>
      <DialPicture name={level === 'ok' ? 'dong-ho' : 'dong-ho-do'} />
      <img className="dial-air" src="./assets/ui/khung/cung.webp" alt="" style={{ '--air': `${ratio * SWEEP}deg` } as CSSProperties} />
      <div className="dial-hand" style={{ rotate: `${(ratio - 0.5) * SWEEP}deg` }}>
        <DialPicture name="kim" />
      </div>
      <svg viewBox="-25 -25 250 250" aria-label={t('Còn {seconds} giây hơi, sâu {depth} mét', { seconds, depth })}>
        <text className="dial-time" x="100" y="119">{formatTime(seconds)}</text>
        <text className="dial-depth" x="100" y="149">{t('sâu {depth} m', { depth })}</text>
      </svg>
      <BoatNeedle />
    </div>
  )
}

/** Nhắc vì sao nhìn mờ: đang dưới nước mà chưa mua kính. */
function MaskWarning() {
  const isDiving = useGame((state) => state.phase === 'diving')
  if (!isDiving || breathingKit().clearVision) return null
  return <p className="no-mask">{t('Chưa có kính')}</p>
}

/** Chỉ hiện khi đã có cơ sở làm ăn, vì điểm chuyến chỉ nhân tiền làm ăn. */
function TripScore() {
  const career = useCareer((state) => state)
  useGame((state) => state.bag)
  if (!career.active || dailyProfit(career.biz) === 0) return null
  const score = tripScore(saleAmount(), career.diveZone)
  return (
    <span className="bag-score" data-full={score >= 1}>
      {t('Điểm chuyến {percent}%', { percent: Math.floor(score * 100) })}
    </span>
  )
}

const clearToast = () => setUi({ toast: null })

const BAG_PICTURES = 3

/** Tờ phiếu ghi túi hàng: ba con mới nhất, cân nặng và tiền. */
function BagMeter() {
  const bag = useGame((state) => state.bag)
  const capacity = useGame((state) => state.bagCapacityKg)
  const weight = bagWeight(bag)
  return (
    <div className="bag sheet" data-full={weight > capacity * 0.9}>
      {bag.length > 0 && (
        <div className="bag-catch">
          {bag.slice(-BAG_PICTURES).map((item) => (
            <CatchPicture key={item.id} species={item.species} />
          ))}
        </div>
      )}
      <div className="bag-text">
        <span className="bag-weight">
          <b>{formatNumber(weight, 2)}</b> / {formatKg(capacity)} kg
        </span>
        <b className="bag-value">{formatMoney(saleAmount())}</b>
        <TripScore />
      </div>
    </div>
  )
}

function ShiftWarning() {
  const secondsLeft = useGame((state) => Math.ceil(state.shiftLeft))
  const inReef = useGame((state) => state.zone === 'zone_reef')
  const isWading = useDay((state) => state.active && state.plan.go === 'wade')
  if (!inReef || secondsLeft > SHIFT_WARNING_SECONDS) return null
  if (secondsLeft <= 0 && isWading) return <p className="shift">{t('Hết ca. Lội vô bờ thôi.')}</p>
  if (secondsLeft <= 0) return <p className="shift">{t('Hết ca. Ngoi lên thuyền thôi.')}</p>
  return <p className="shift">{t('Sắp hết ca, còn {seconds} giây', { seconds: secondsLeft })}</p>
}

const RING_LENGTH = 2 * Math.PI * 30

function Reticle() {
  const progress = useGame((state) => state.grabProgress)
  const alert = useGame((state) => state.alert)
  return (
    <svg className="reticle" viewBox="-40 -40 80 80" aria-hidden="true">
      <circle className="reticle-dot" r="2" />
      {alert !== null && (
        <g className="reticle-alert" data-high={alert >= 0.5} style={{ opacity: 0.25 + alert * 0.75 }}>
          <path d="M-16 -12a20 20 0 0 0 0 24" />
          <path d="M16 -12a20 20 0 0 1 0 24" />
        </g>
      )}
      {progress !== null && (
        <>
          <circle className="reticle-track" r="30" />
          <circle
            className="reticle-ring"
            r="30"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - progress)}
          />
        </>
      )}
    </svg>
  )
}

/** "E: bắt từ trên lưng" thành phím E và lời nhắc. Cảm ứng thì ẩn phím. */
export function Prompt() {
  const prompt = useGame((state) => state.prompt)
  if (!prompt) return null
  const [, key, text] = prompt.match(/^([^:]{1,14}): (.+)$/) ?? [null, null, prompt]
  return (
    <p className="prompt">
      {key && <kbd>{key}</kbd>}
      <span>{text}</span>
    </p>
  )
}

export function Toast() {
  const toast = useUi((state) => state.toast)
  if (!toast) return null
  const { id, item, text } = toast
  if (!item) return <p className="toast" key={id} onAnimationEnd={clearToast}>{text}</p>
  return (
    <div className="toast toast-catch" key={id} onAnimationEnd={clearToast}>
      <CatchPicture species={item.species} />
      <b>{t(SPECIES[item.species].name)}</b>
      <span>
        {formatNumber(item.weightKg, 2)} kg{item.damaged && `, ${t('gãy râu')}`}
      </span>
      <strong>{formatMoney(catchPrice(item))}</strong>
    </div>
  )
}

/** Cột của nút trong hình nut-tron.webp: đèn, góc nhìn, dừng, nhanh, lên, xuống. */
export const knob = (column: number) => ({ '--picture': column }) as CSSProperties

function TouchControls() {
  const action = useGame((state) => state.action)
  const isPoke = action === 'poke'
  return (
    <div className="touch">
      <div className="stick" ref={bindStick}>
        <i />
      </div>
      <div className="pad">
        <button className="round pad-sprint" aria-label={t('Bơi nhanh')} {...holdButton('sprint')} style={knob(3)} />
        <button className="round pad-up" aria-label={t('Nổi lên')} {...holdButton('up')} style={knob(4)} />
        <button className="round pad-down" aria-label={t('Lặn xuống')} {...holdButton('down')} style={knob(5)} />
        <button className="round pad-action" data-action={action ?? 'none'} {...actionButton()}>
          <span>{isPoke ? t('Chọc que') : t('Bắt')}</span>
        </button>
      </div>
    </div>
  )
}

function TopButtons() {
  const lightOn = useGame((state) => state.lightOn)
  const view = useGame((state) => state.view)
  return (
    <div className="top-buttons">
      {breathingKit().hasLight && (
        <button className="round" aria-label={t('Đèn lặn')} aria-pressed={lightOn} onClick={toggleLight} style={knob(0)} />
      )}
      <button className="round" aria-label={t('Đổi góc nhìn')} aria-pressed={view === 'third'} onClick={toggleView} style={knob(1)} />
      <button className="round" aria-label={t('Tạm dừng')} onClick={pause} style={knob(2)} />
    </div>
  )
}

function Vignette() {
  const ratio = useGame((state) => Math.round((state.oxygen / state.oxygenMax) * 50) / 50)
  const isDiving = useGame((state) => state.phase === 'diving')
  if (!isDiving || ratio > LOW_OXYGEN) return null
  return (
    <div
      className="vignette"
      data-level={oxygenLevel(ratio)}
      data-fading={ratio <= 0}
      style={{ opacity: 0.35 + 0.65 * (1 - ratio / LOW_OXYGEN) }}
    />
  )
}

export function Hud() {
  const phase = useGame((state) => state.phase)
  return (
    <div className="hud" data-phase={phase}>
      <Vignette />
      <AirGauge />
      <MaskWarning />
      <BagMeter />
      <TopButtons />
      <GoalLine />
      <ShiftWarning />
      <Reticle />
      <Prompt />
      <TouchControls />
      <Toast />
    </div>
  )
}
