import type { CSSProperties } from 'react'
import data from '../../game/data/day.json' with { type: 'json' }
import { hasClearVision, useDay } from '../../game/day.ts'
import { createStore, getState, subscribe, useGame } from '../../game/store.ts'
import './noMask.css'

const KEY = 'tho-lan.no-mask'
const { strongSec, clearCenter } = data.noMask
const NOTE_SEC = 4
const RINSE_SEC = 3.5

interface NoMaskState {
  isOn: boolean
  /** từng lặn mắt trần: lượt đầu có kính sẽ thấy nước tràn qua mép kính */
  owesRinse: boolean
  /** đang ở dưới nước, kể cả lúc tạm dừng */
  isUnder: boolean
  /** giây còn lại của ca lúc lần đầu chìm xuống, null khi chưa lặn */
  startedAt: number | null
  kind: 'blur' | 'rinse' | null
}

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return { isOn: saved?.isOn !== false, owesRinse: saved?.owesRinse === true }
  } catch {
    return { isOn: true, owesRinse: false }
  }
}

const store = createStore<NoMaskState>({ ...readSaved(), isUnder: false, startedAt: null, kind: null })

function save(partial: Partial<Pick<NoMaskState, 'isOn' | 'owesRinse'>>) {
  store.setState(partial)
  const { isOn, owesRinse } = store.getState()
  try {
    localStorage.setItem(KEY, JSON.stringify({ isOn, owesRinse }))
  } catch {
    // Trình duyệt chặn lưu: chỉ nhớ trong phiên này.
  }
}

/** Lần chìm đầu của lượt lặn: mắt trần thì nhòe, vừa có kính thì tráng nước một lần. */
function startDive(startedAt: number) {
  const { owesRinse } = store.getState()
  if (!hasClearVision()) {
    store.setState({ startedAt, kind: 'blur' })
    save({ owesRinse: true })
    return
  }
  store.setState({ startedAt, kind: owesRinse ? 'rinse' : null })
  if (owesRinse) save({ owesRinse: false })
}

// Đếm theo đồng hồ ca lặn nên tạm dừng không mất giây nào, nổi lên lấy hơi rồi xuống lại cũng không nhòe mạnh lại từ đầu.
subscribe(() => {
  const { phase, zone, shiftLeft } = getState()
  if (phase === 'paused') return
  const isUnder = phase === 'diving' && zone === 'zone_reef'
  if (isUnder && store.getState().startedAt === null) startDive(shiftLeft)
  store.setState({ isUnder })
  if (!isUnder && phase !== 'surface') store.setState({ startedAt: null, kind: null })
})

function Blur({ startedAt }: { startedAt: number }) {
  const isStrong = useGame((state) => state.shiftLeft > 0 && startedAt - state.shiftLeft < strongSec)
  const hasNote = useGame((state) => state.shiftLeft > 0 && startedAt - state.shiftLeft < NOTE_SEC)
  return (
    <>
      <i className="wet-edge" data-strong={isStrong} />
      {isStrong && <i className="eyelids" />}
      {isStrong && <i className="eye-bubbles"><b /><b /><b /><b /><b /><b /></i>}
      {isStrong && <p data-on={hasNote}>Chưa có kính</p>}
    </>
  )
}

/** Nước còn đọng mép kính rồi rút hết. */
function Rinse({ startedAt }: { startedAt: number }) {
  const isWet = useGame((state) => startedAt - state.shiftLeft < RINSE_SEC)
  return isWet && <i className="mask-rinse" />
}

/** Lớp phủ dưới HUD: chưa có kính lặn thì rìa màn hình nhòe, giữa luôn rõ. */
export function NoMask() {
  const { isOn, isUnder, startedAt, kind } = store.useStore((state) => state)
  const isLow = useGame((state) => state.quality === 'low')
  const isPaused = useGame((state) => state.phase === 'paused')
  if (!isOn || !isUnder || startedAt === null || !kind) return null
  return (
    <div className="no-mask" data-low={isLow} data-paused={isPaused} style={{ '--clear': `${clearCenter * 100}%` } as CSSProperties}>
      {kind === 'blur' ? <Blur startedAt={startedAt} /> : <Rinse startedAt={startedAt} />}
    </div>
  )
}

/** Dòng bật tắt ở màn Tạm dừng, chỉ có ở bản ngày chơi. */
export function NoMaskSetting() {
  const isDayMode = useDay((state) => state.active)
  const isOn = store.useStore((state) => state.isOn)
  if (!isDayMode) return null
  return (
    <div className="setting">
      <span>Nhòe khi chưa có kính</span>
      <button className="sound" aria-pressed={isOn} onClick={() => save({ isOn: !isOn })}>
        {isOn ? 'Đang bật' : 'Đang tắt'}
      </button>
    </div>
  )
}
