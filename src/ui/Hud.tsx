import { bagValue, bagWeight, CRITICAL_OXYGEN, LOW_OXYGEN, priceOf, SPECIES } from '../game/balance.ts'
import { formatKg, formatMoney, pause, toggleLight, toggleView } from '../game/actions.ts'
import { useGame } from '../game/store.ts'
import { actionButton, bindStick, holdButton } from '../input/input.ts'
import { Icon } from './icons.tsx'
import { CatchPicture } from './pictures.tsx'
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

/** Kim quét từ -130 độ (hết hơi) tới 130 độ (đầy hơi). */
const SWEEP = 260
const needleAngle = (ratio: number) => (ratio - 0.5) * SWEEP

function pointAt(radius: number, angle: number) {
  const radian = (angle * Math.PI) / 180
  return `${(100 + radius * Math.sin(radian)).toFixed(1)} ${(100 - radius * Math.cos(radian)).toFixed(1)}`
}

function arcPath(from: number, to: number) {
  const isLarge = needleAngle(to) - needleAngle(from) > 180
  return `M${pointAt(70, needleAngle(from))}A70 70 0 ${Number(isLarge)} 1 ${pointAt(70, needleAngle(to))}`
}

const TICKS = Array.from({ length: 11 }, (_, index) => needleAngle(index / 10))

function BoatNeedle() {
  const bearing = useGame((state) => state.boatBearing && Math.round((state.boatBearing * 180) / Math.PI))
  if (bearing === null) return null
  return (
    <g transform={`rotate(${bearing} 100 100)`}>
      <path className="dial-boat" d="M100 -3l13 22h-26z" />
    </g>
  )
}

/** Phần đứng yên của đồng hồ. Tách riêng để không vẽ lại theo hơi. */
function DialFace() {
  return (
    <>
      <defs>
        <linearGradient id="dial-brass" x2="1" y2="1">
          <stop offset="0" stopColor="#fbe6a8" />
          <stop offset="0.35" stopColor="#b98a3a" />
          <stop offset="0.6" stopColor="#f0cd7c" />
          <stop offset="1" stopColor="#6d4a17" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="100" fill="url(#dial-brass)" />
      <circle cx="100" cy="100" r="86" fill="#3c2710" />
      <circle className="dial-face" cx="100" cy="100" r="83" />
      <path className="dial-safe" d={arcPath(LOW_OXYGEN, 1)} />
      <path className="dial-danger" d={arcPath(0, LOW_OXYGEN)} />
      {TICKS.map((angle) => (
        <path key={angle} className="dial-tick" d={`M${pointAt(78, angle)}L${pointAt(62, angle)}`} />
      ))}
    </>
  )
}

/** Đồng hồ hơi bằng đồng: kim vào vùng đỏ là phải ngoi lên. */
function AirGauge() {
  const ratio = useGame((state) => Math.round((state.oxygen / state.oxygenMax) * 200) / 200)
  const seconds = useGame((state) => Math.ceil(state.oxygen))
  const depth = useGame((state) => formatKg(state.depth))
  return (
    <div className="dial" data-level={oxygenLevel(ratio)}>
      <svg viewBox="0 0 200 200" aria-label={`Còn ${seconds} giây hơi, sâu ${depth} mét`}>
        <DialFace />
        <path className="dial-needle" d="M100 30l6 78h-12z" transform={`rotate(${needleAngle(ratio)} 100 100)`} />
        <circle cx="100" cy="100" r="11" fill="url(#dial-brass)" stroke="#3c2710" strokeWidth="2" />
        <text className="dial-time" x="100" y="147">{formatTime(seconds)}</text>
        <text className="dial-depth" x="100" y="171">sâu {depth} m</text>
        <BoatNeedle />
      </svg>
    </div>
  )
}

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
          <b>{formatKg(weight)}</b> / {formatKg(capacity)} kg
        </span>
        <b className="bag-value">{formatMoney(bagValue(bag))}</b>
      </div>
    </div>
  )
}

function ShiftWarning() {
  const secondsLeft = useGame((state) => Math.ceil(state.shiftLeft))
  const inReef = useGame((state) => state.zone === 'zone_reef')
  if (!inReef || secondsLeft > SHIFT_WARNING_SECONDS) return null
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
function Prompt() {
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
      <CatchPicture species={item.species} />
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
      <AirGauge />
      <BagMeter />
      <TopButtons />
      <ShiftWarning />
      <Reticle />
      <Prompt />
      <TouchControls />
      <Toast />
    </div>
  )
}
