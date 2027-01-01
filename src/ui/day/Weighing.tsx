import { useState, type CSSProperties } from 'react'
import { formatMoney, saleAmount } from '../../game/actions.ts'
import { getCareer, pendingReward } from '../../game/career/career.ts'
import { quoteBag, speciesName } from '../../game/career/rules.ts'
import type { CareerSpecies } from '../../game/career/types.ts'
import { jobResults, type JobResult } from '../../game/day.ts'
import { weighIn } from '../../game/dayActions.ts'
import { emit, getState } from '../../game/store.ts'
import type { SpeciesId } from '../../game/types.ts'
import { CatchPicture } from '../pictures.tsx'
import { thenLook } from './thenLook.ts'
import { formatNumber, locale, t } from '../../i18n/i18n.ts'

/** Kim quay cho mỗi loài. Máy xin bớt chuyển động thì coi như đứng ngay. */
const TURN_SEC = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : 1.5
const DIAL_KG = [1, 2, 5, 10, 20, 50, 100]
const SWEEP = 260

const formatKg = (kg: number) => `${formatNumber(kg, 2)} kg`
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
    <div className="clock">
      <img src="./assets/ui/khung/dong-ho.webp" alt="" />
      <svg viewBox="0 0 250 250" aria-hidden="true">
        {Array.from({ length: 21 }, (_, index) => (
          <path key={index} d={index % 5 === 0 ? 'M125 49v18' : 'M125 52v10'} transform={`rotate(${-130 + (index * SWEEP) / 20} 125 125)`} />
        ))}
        <text x="86" y="158">0</text>
        <text x="125" y="83">{(max / 2).toLocaleString(locale)}</text>
        <text x="164" y="158">{max}</text>
      </svg>
      <img
        className="needle"
        src="./assets/ui/khung/kim.webp"
        alt=""
        data-turning={species !== undefined}
        style={turn}
        onAnimationStart={() => species && emit({ type: 'scaleTurn', species, seconds: TURN_SEC })}
        onAnimationEnd={onStop}
      />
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
      <b>{isDone ? formatMoney(reward) : t('chưa đủ, {done}/{need}', { done, need })}</b>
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
        <OrderRow {...main} label={t('Đơn: {count} con {name}', { count: main.need, name: main.text.toLowerCase() })} />
        {bonus && <OrderRow {...bonus} label={t('Thêm: {goal}', { goal: bonus.text.toLowerCase() })} />}
      </ul>
      {hasFainted && <p className="receipt-note">{t('Ngất dưới nước nên hàng chỉ bán được nửa giá.')}</p>}
      <p className="stamp" data-done={main.isDone} onAnimationStart={ring}>{main.isDone ? t('Xong đơn') : t('Chưa đủ đơn')}</p>
      <button className="sell" autoFocus onClick={thenLook(weighIn)}>
        {t('Nhận hết')} <strong>{formatMoney(total)}</strong>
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
    <section className="weigh" onClick={isDone ? undefined : () => stop(rows.length)}>
      <figure>
        <Dial
          key={current?.species ?? 'total'}
          kg={current?.kg ?? totalKg}
          species={current?.species as SpeciesId | undefined}
          onStop={() => stop(step + 1)}
        />
        <div className="pan" key={`pan-${step}`}>
          {current && <CatchPicture species={current.species} />}
          {isDone && rows.map(({ species }) => <CatchPicture key={species} species={species} />)}
        </div>
      </figure>
      <div className="receipt">
        <header>
          <h2>{t('Phiếu cân')}</h2>
        </header>
        {rows.length === 0 && <p>{t('Hôm nay về tay không.')}</p>}
        <ul>
          {rows.map(({ species, count, kg, amount }, index) => (
            <li key={species} data-waiting={index > step}>
              <CatchPicture species={species} />
              <span>{t(speciesName(species))}</span>
              <span>{t('{count} con, {weight}', { count, weight: formatKg(kg) })}</span>
              <Amount to={index > step ? 0 : amount} kind="money" isRunning={index === step} />
            </li>
          ))}
        </ul>
        {isDone && <Verdict />}
        {!isDone && <button autoFocus>{t('Bấm để bỏ qua')}</button>}
      </div>
    </section>
  )
}
