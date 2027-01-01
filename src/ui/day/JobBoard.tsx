import { formatMoney } from '../../game/actions.ts'
import { getDay, hasFatherBoat, jobResults, todayPlan } from '../../game/day.ts'
import { acceptJob, closePanel } from '../../game/dayActions.ts'
import { CatchPicture } from '../pictures.tsx'
import { thenLook } from './thenLook.ts'
import { t } from '../../i18n/i18n.ts'

/** Bảng việc treo ở vựa: bắt con gì, mấy con, tiền công, làm thêm được gì. */
export function JobBoard() {
  const [main, bonus] = jobResults()
  const { go, main: target } = todayPlan()
  const wanted = { count: main.need, name: main.text.toLowerCase() }
  const hasJob = getDay().job !== null
  const ride = hasFatherBoat() ? t('Đi thuyền của cha ra Bãi Rạn') : t('Đi nhờ thuyền ông Tư ra Bãi Rạn')
  return (
    <section className="board">
      <h2>{t('Việc hôm nay')}</h2>
      <div className="sheet job">
        <CatchPicture species={target.species} />
        <div>
          <h3>{target.species === 'top_shell' ? t('Nhặt {count} ổ {name}', wanted) : t('Bắt {count} con {name}', wanted)}</h3>
          {hasJob && <p>{t('Đã được {done}/{need}', { done: main.done, need: main.need })}</p>}
          <p>{go === 'wade' ? t('Lội ra bãi cạn, nhặt bằng tay') : ride}</p>
        </div>
        <dl>
          <dt>{t('Tiền công')}</dt>
          <dd>{formatMoney(main.reward)}</dd>
          {bonus && <dt>{t('Làm thêm: {goal}', { goal: bonus.text.toLowerCase() })}</dt>}
          {bonus && <dd>{formatMoney(bonus.reward)}</dd>}
        </dl>
        <small>{t('Tiền hàng cân ký tính riêng. Không kịp cũng không mất gì.')}</small>
      </div>
      {!hasJob && <button className="primary" autoFocus onClick={thenLook(acceptJob)}>{t('Nhận việc')}</button>}
      {hasJob && <button className="primary" autoFocus onClick={thenLook(closePanel)}>{t('Làm tiếp')}</button>}
    </section>
  )
}
