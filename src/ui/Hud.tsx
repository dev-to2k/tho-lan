import { bagWeight, CRITICAL_OXYGEN, LOW_OXYGEN, priceOf, SPECIES } from '../game/balance.ts'
import { formatKg, formatMoney, pause, saleAmount, toggleLight, toggleView } from '../game/actions.ts'
import { useCareer } from '../game/career/career.ts'
import { dailyProfit, tripScore } from '../game/career/rules.ts'
import { useGame } from '../game/store.ts'
import { actionButton, bindStick, holdButton } from '../input/input.ts'
import { useDay } from '../game/day.ts'
import { GoalLine } from './day/GoalLine.tsx'
import { Icon } from './icons.tsx'
import { useUi } from './uiState.ts'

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

const ARC = 'M 48.500 151.500 A 73 73 0 1 1 151.500 151.500'

function BoatNeedle() {
  const bearing = useGame((state) => state.boatBearing)
  if (bearing === null) return null
  return (
    <g transform={`rotate(${(bearing * 180) / Math.PI} 100 100)`}>
      <path className="dial-boat" d="M100 3l8 15h-16z" />
    </g>
  )
}

/** Đồng hồ lặn: vòng vạch là hơi, số lớn là giây hơi còn lại. */
function DiveComputer() {
  const oxygen = useGame((state) => state.oxygen)
  const oxygenMax = useGame((state) => state.oxygenMax)
  const depth = useGame((state) => state.depth)
  const ratio = oxygen / oxygenMax
  return (
    <div className="dial" data-level={oxygenLevel(ratio)}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="dial-glass" cx="38%" cy="28%">
            <stop offset="0" stopColor="#17383b" />
            <stop offset="1" stopColor="#051517" />
          </radialGradient>
          <mask id="dial-left">
            <path d={ARC} pathLength="100" stroke="#fff" strokeWidth="18" fill="none" strokeDasharray={`${ratio * 100} 200`} />
          </mask>
        </defs>
        <circle className="dial-case" cx="100" cy="100" r="96" />
        <circle className="dial-glass" cx="100" cy="100" r="86" fill="url(#dial-glass)" />
        <path className="dial-ticks" d={ARC} pathLength="180" />
        <path className="dial-ticks dial-ticks-on" d={ARC} pathLength="180" mask="url(#dial-left)" />
        <path className="dial-scratch" d="M44 62l31-17M52 70l14-8M128 158l29-13M139 40l9 7" />
        <BoatNeedle />
      </svg>
      <div className="dial-text">
        <span className="dial-label">Hơi</span>
        <strong className="dial-time">{formatTime(oxygen)}</strong>
        <span className="dial-depth">
          {formatKg(depth)}
          <small> m</small>
        </span>
      </div>
    </div>
  )
}

/** Chỉ hiện khi đã có cơ sở làm ăn, vì điểm chuyến chỉ nhân tiền làm ăn. */
function TripScore() {
  const career = useCareer((state) => state)
  useGame((state) => state.bag)
  if (!career.active || dailyProfit(career.biz) === 0) return null
  const score = tripScore(saleAmount(), career.diveZone)
  return (
    <span className="bag-score" data-full={score >= 1}>
      Điểm chuyến {Math.floor(score * 100)}%
    </span>
  )
}

function BagMeter() {
  const bag = useGame((state) => state.bag)
  const capacity = useGame((state) => state.bagCapacityKg)
  const weight = bagWeight(bag)
  return (
    // key đổi khi túi đổi, để dòng này sáng lên rồi dịu lại
    <div className="bag" key={bag.length} data-full={weight > capacity * 0.9}>
      <Icon name="bag" />
      <div className="bag-text">
        <span>
          <b>{formatKg(weight)}</b> / {formatKg(capacity)} kg
        </span>
        <span className="bag-value">{formatMoney(saleAmount())}</span>
        <TripScore />
      </div>
      <div className="bag-bar">
        <i style={{ scale: `${Math.min(1, weight / capacity)} 1` }} />
      </div>
    </div>
  )
}

function ShiftWarning() {
  const secondsLeft = useGame((state) => Math.ceil(state.shiftLeft))
  const inReef = useGame((state) => state.zone === 'zone_reef')
  const isWading = useDay((state) => state.active && state.plan.go === 'wade')
  if (!inReef || secondsLeft > SHIFT_WARNING_SECONDS) return null
  if (secondsLeft <= 0 && isWading) return <p className="shift">Hết ca. Lội vô bờ thôi.</p>
  if (secondsLeft <= 0) return <p className="shift">Hết ca. Ngoi lên thuyền thôi.</p>
  return <p className="shift">Sắp hết ca, còn {secondsLeft} giây</p>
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
        <circle
          className="reticle-ring"
          r="30"
          strokeDasharray={RING_LENGTH}
          strokeDashoffset={RING_LENGTH * (1 - progress)}
        />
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
  if (!item) return <p className="toast" key={id}>{text}</p>
  return (
    <div className="toast toast-catch" key={id}>
      <b>{SPECIES[item.species].name}</b>
      <span>
        {item.weightKg.toFixed(2).replace('.', ',')} kg{item.damaged && ', gãy râu'}
      </span>
      <strong>{formatMoney(priceOf(item))}</strong>
    </div>
  )
}

function TouchControls() {
  const action = useGame((state) => state.action)
  const isPoke = action === 'poke'
  return (
    <div className="touch">
      <div className="stick" ref={bindStick}>
        <i />
      </div>
      <div className="pad">
        <button className="round pad-sprint" aria-label="Bơi nhanh" {...holdButton('sprint')}>
          <Icon name="sprint" />
        </button>
        <button className="round pad-up" aria-label="Nổi lên" {...holdButton('up')}>
          <Icon name="up" />
        </button>
        <button className="round pad-down" aria-label="Lặn xuống" {...holdButton('down')}>
          <Icon name="down" />
        </button>
        <button className="round pad-action" data-ready={action !== null} {...actionButton()}>
          <Icon name={isPoke ? 'poke' : 'grab'} />
          <span>{isPoke ? 'Chọc que' : 'Bắt'}</span>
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
      <button className="round" aria-label="Đèn lặn" aria-pressed={lightOn} onClick={toggleLight}>
        <Icon name="light" />
      </button>
      <button className="round" aria-label="Đổi góc nhìn" aria-pressed={view === 'third'} onClick={toggleView}>
        <Icon name="view" />
      </button>
      <button className="round" aria-label="Tạm dừng" onClick={pause}>
        <Icon name="pause" />
      </button>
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
      <DiveComputer />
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
