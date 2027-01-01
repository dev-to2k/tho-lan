import type { ComponentType } from 'react'
import { formatMoney, saleAmount } from '../../game/actions.ts'
import { pendingReward } from '../../game/career/career.ts'
import { getDay, jobResults, todayPlan, useDay, type JobResult, type Panel } from '../../game/day.ts'
import { acceptJob, closePanel, sleep, weighIn } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { requestLook } from '../../input/input.ts'
import { useStoryView } from '../../story/view.ts'

/** Nút quay lại bến phải khóa chuột ngay trong thao tác bấm. */
const thenLook = (action: () => void) => () => {
  action()
  void requestLook()
}

function JobRow({ text, need, reward }: JobResult) {
  return (
    <li>
      <span>{text}{need > 1 && !text.startsWith('Đủ') && <b> x{need}</b>}</span>
      <strong>+{formatMoney(reward)}</strong>
    </li>
  )
}

function JobBoard() {
  const [main, bonus] = jobResults()
  const hasJob = getDay().job !== null
  return (
    <>
      <h2>Việc hôm nay</h2>
      <ul className="job">
        <JobRow {...main} />
      </ul>
      {bonus && <h3>Làm thêm được thì</h3>}
      {bonus && (
        <ul className="job">
          <JobRow {...bonus} />
        </ul>
      )}
      <p>{todayPlan().go === 'wade' ? 'Lội bãi cạn, nhặt bằng tay.' : 'Ông Tư cho đi nhờ thuyền ra Bãi Rạn.'} Không kịp cũng không mất gì.</p>
      {!hasJob && <button className="primary" autoFocus onClick={thenLook(acceptJob)}>Nhận việc</button>}
      {hasJob && <button className="primary" autoFocus onClick={thenLook(closePanel)}>Đi thôi</button>}
    </>
  )
}

function ResultRow({ text, done, need, reward, isDone }: JobResult) {
  return (
    <li data-done={isDone}>
      <span>{text}</span>
      <b>{done}/{need}</b>
      <strong>{isDone ? `+${formatMoney(reward)}` : 'Chưa đủ'}</strong>
    </li>
  )
}

function Weighing() {
  const results = jobResults()
  return (
    <>
      <h2>Cân hàng</h2>
      <ul className="job">
        {results.map((result) => (
          <ResultRow key={result.text} {...result} />
        ))}
      </ul>
      <p className="job-total">
        Tiền hàng <strong>{formatMoney(saleAmount())}</strong>
      </p>
      <p className="job-total">
        Tiền thưởng <strong>{formatMoney(pendingReward())}</strong>
      </p>
      <button className="primary" autoFocus onClick={thenLook(weighIn)}>
        Bán hết, nhận {formatMoney(saleAmount() + pendingReward())}
      </button>
    </>
  )
}

function Sleep() {
  const day = useGame((state) => state.day)
  const money = useGame((state) => state.money)
  const hasBag = useGame((state) => state.bag.length > 0)
  return (
    <>
      <h2>Hết ngày {day}</h2>
      <p>
        Trong túi còn <b>{formatMoney(money)}</b>.
      </p>
      {hasBag && <p>Hàng hôm nay chưa bán. Cân xong rồi hẵng ngủ.</p>}
      <button className="primary" autoFocus onClick={thenLook(sleep)}>Ngủ tới sáng</button>
      <button onClick={thenLook(closePanel)}>Khoan đã</button>
    </>
  )
}

const PANELS: Record<Panel, ComponentType> = { job: JobBoard, weigh: Weighing, sleep: Sleep }

/** Bảng mở trên bến. Cảnh 3D đứng yên phía sau. */
export function DayPanel() {
  const panel = useDay((state) => state.panel)
  const inScene = useStoryView((state) => state.scene !== null)
  if (!panel || inScene) return null
  const Content = PANELS[panel]
  return (
    <main className="day-panel">
      <div className="day-paper">
        <Content />
      </div>
    </main>
  )
}
