import { formatMoney } from '../../game/actions.ts'
import { getDay, jobResults, todayPlan } from '../../game/day.ts'
import { acceptJob, closePanel } from '../../game/dayActions.ts'
import { CatchPicture } from '../pictures.tsx'
import { thenLook } from './thenLook.ts'

/** Bảng việc treo ở vựa: bắt con gì, mấy con, tiền công, làm thêm được gì. */
export function JobBoard() {
  const [main, bonus] = jobResults()
  const { go, main: target } = todayPlan()
  const hasJob = getDay().job !== null
  return (
    <section className="board">
      <h2>Việc hôm nay</h2>
      <div className="sheet job">
        <CatchPicture species={target.species} />
        <div>
          <h3>Bắt {main.need} con {main.text.toLowerCase()}</h3>
          <p>{go === 'wade' ? 'Lội ra bãi cạn, nhặt bằng tay' : 'Đi nhờ thuyền ông Tư ra Bãi Rạn'}</p>
        </div>
        <dl>
          <dt>Tiền công</dt>
          <dd>{formatMoney(main.reward)}</dd>
          {bonus && <dt>Làm thêm: {bonus.text.toLowerCase()}</dt>}
          {bonus && <dd>{formatMoney(bonus.reward)}</dd>}
        </dl>
        <small>Tiền hàng cân ký tính riêng. Không kịp cũng không mất gì.</small>
      </div>
      {!hasJob && <button className="primary" autoFocus onClick={thenLook(acceptJob)}>Nhận việc</button>}
      {hasJob && <button className="primary" autoFocus onClick={thenLook(closePanel)}>Đã nhận, đi thôi</button>}
    </section>
  )
}
