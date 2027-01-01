import { useState, type CSSProperties } from 'react'
import { formatMoney, saleAmount } from '../../game/actions.ts'
import { getCareer, pendingReward } from '../../game/career/career.ts'
import { quoteBag, speciesName } from '../../game/career/rules.ts'
import type { CareerSpecies } from '../../game/career/types.ts'
import { jobResults, type JobResult } from '../../game/day.ts'
import { weighIn } from '../../game/dayActions.ts'
import { emit, getState } from '../../game/store.ts'
import type { SpeciesId } from '../../game/types.ts'
import { SpeciesImage } from './SpeciesImage.tsx'
import { thenLook } from './thenLook.ts'

/** Kim quay cho mỗi loài. Máy xin bớt chuyển động thì coi như đứng ngay. */
const TURN_SEC = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : 1.5
const DIAL_KG = [1, 2, 5, 10, 20, 50, 100]
const SWEEP = 260

const formatKg = (kg: number) => `${kg.toFixed(2).replace('.', ',')} kg`
const FORMAT = { kg: formatKg, money: formatMoney }

interface Row {
  species: CareerSpecies
  count: number
  kg: number
  amount: number
}

/** Gộp túi hàng theo loài, giá như lúc bán. */
function weighRows(): Row[] {
  const { bag, saleMult } = getState()
  const rows = new Map<CareerSpecies, Row>()
  for (const { item, amount } of quoteBag(bag, getCareer()).lines) {
    const row = rows.get(item.species) ?? { species: item.species, count: 0, kg: 0, amount: 0 }
    row.count += 1
    row.kg += item.weightKg
    row.amount += amount * saleMult
    rows.set(item.species, row)
  }
  return [...rows.values()]
}

/** Ref của thẻ trống có data-to: số chạy từ 0 lên cùng lúc với kim. */
function countUp(node: HTMLElement | null) {
  if (!node) return
  const { to, kind } = node.dataset
  const start = performance.now()
  let frame = 0
  const tick = () => {
    const part = Math.min(1, (performance.now() - start) / (TURN_SEC * 800))
    node.textContent = FORMAT[kind as keyof typeof FORMAT](Number(to) * (1 - (1 - part) ** 3))
    if (part < 1) frame = requestAnimationFrame(tick)
  }
  tick()
  return () => cancelAnimationFrame(frame)
}

function Amount({ to, kind, isRunning }: { to: number; kind: keyof typeof FORMAT; isRunning: boolean }) {
  if (!isRunning) return <b>{FORMAT[kind](to)}</b>
  return <b key="run" ref={countUp} data-to={to} data-kind={kind} />
}

interface DialProps {
  kg: number
  species?: SpeciesId
  onStop: () => void
}

/** Mặt cân đồng hồ. Đang cân loài nào thì kim quay từ 0 tới số ký của loài đó. */
function Dial({ kg, species, onStop }: DialProps) {
  const max = DIAL_KG.find((limit) => limit >= kg) ?? kg
  const turn = { '--to': `${(SWEEP * kg) / max}deg`, animationDuration: `${TURN_SEC}s` } as CSSProperties
  return (
    <div className="dial-scale">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className="scale-brass" cx="100" cy="100" r="97" />
        <circle className="scale-face" cx="100" cy="100" r="85" />
        {Array.from({ length: 21 }, (_, index) => (
          <path key={index} d={index % 5 === 0 ? 'M100 20v17' : 'M100 20v9'} transform={`rotate(${-130 + (index * SWEEP) / 20} 100 100)`} />
        ))}
        <text x="60" y="140">0</text>
        <text x="100" y="56">{String(max / 2).replace('.', ',')}</text>
        <text x="140" y="140">{max}</text>
        <g
          className="scale-needle"
          data-turning={species !== undefined}
          style={turn}
          onAnimationStart={() => species && emit({ type: 'scaleTurn', species, seconds: TURN_SEC })}
          onAnimationEnd={onStop}
        >
          <path d="M100 30l5 78H95z" />
        </g>
        <circle className="scale-brass" cx="100" cy="100" r="10" />
      </svg>
      <Amount to={kg} kind="kg" isRunning={species !== undefined} />
    </div>
  )
}

const MARK = { true: '✓', false: '' }

function OrderRow({ label, done, need, reward, isDone }: JobResult & { label: string }) {
  return (
    <li data-done={isDone}>
      <i>{MARK[`${isDone}`]}</i>
      <span>{label}</span>
      <em>{need > 1 && `${done}/${need}`}</em>
      <b>{isDone ? formatMoney(reward) : 'chưa đủ'}</b>
    </li>
  )
}

/** So với đơn rồi tổng nhận, hiện khi mọi loài đã lên cân. */
function Verdict() {
  const [main, bonus] = jobResults()
  const total = saleAmount() + pendingReward()
  const hasFainted = getState().saleMult < 1
  const ring = () => emit({ type: 'jobResult', isDone: main.isDone, hasBonus: bonus?.isDone ?? false })
  return (
    <>
      <ul className="order">
        <OrderRow {...main} label={`Đơn: ${main.need} con ${main.text.toLowerCase()}`} />
        {bonus && <OrderRow {...bonus} label={`Thêm: ${bonus.text.toLowerCase()}`} />}
      </ul>
      {hasFainted && <p className="aside">Ngất dưới nước nên hàng chỉ bán được nửa giá.</p>}
      <p className="total">
        <span>Tổng nhận</span>
        <strong>{formatMoney(total)}</strong>
      </p>
      <p className="seal" data-done={main.isDone} onAnimationStart={ring}>{main.isDone ? 'Xong đơn' : 'Chưa đủ đơn'}</p>
      <button className="wood plank" autoFocus onClick={thenLook(weighIn)}>
        {total > 0 ? 'Bán hết, lấy tiền' : 'Ra bến'}
      </button>
    </>
  )
}

/** Cân từng loài một. Bấm đâu cũng bỏ qua được. */
export function Weighing() {
  const [step, setStep] = useState(0)
  const rows = weighRows()
  const isDone = step >= rows.length
  const current = isDone ? undefined : rows[step]
  const totalKg = rows.reduce((sum, row) => sum + row.kg, 0)
  const stop = (next: number) => {
    emit({ type: 'scaleStop' })
    setStep(next)
  }
  return (
    <div className="weigh" onClick={isDone ? undefined : () => stop(rows.length)}>
      <figure>
        <Dial
          key={current?.species ?? 'total'}
          kg={current?.kg ?? totalKg}
          species={current?.species as SpeciesId | undefined}
          onStop={() => stop(step + 1)}
        />
        <div className="scale-pan" key={`pan-${step}`}>
          {current && <SpeciesImage id={current.species} />}
          {isDone && rows.map(({ species }) => <SpeciesImage key={species} id={species} />)}
        </div>
      </figure>
      <div className="slip ticket">
        <h2>Phiếu cân</h2>
        {rows.length === 0 && <p>Hôm nay về tay không.</p>}
        <ul>
          {rows.map(({ species, count, kg, amount }, index) => (
            <li key={species} data-waiting={index > step}>
              <span>{speciesName(species)} <small>{count} con</small></span>
              <Amount to={kg} kind="kg" isRunning={index === step} />
              <Amount to={amount} kind="money" isRunning={index === step} />
            </li>
          ))}
        </ul>
        {isDone && <Verdict />}
        {!isDone && <button className="skip" autoFocus>Bấm để bỏ qua</button>}
      </div>
    </div>
  )
}
