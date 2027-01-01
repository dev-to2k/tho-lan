import { formatMoney } from '../../game/actions.ts'
import { earnedToday, nextGear, setNight, useDay } from '../../game/day.ts'
import { closePanel, lieDown, sleep } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { thenLook } from './thenLook.ts'
import { t } from '../../i18n/i18n.ts'

/** Để dành tới đâu rồi cho món đồ kế tiếp. */
function Saving({ money }: { money: number }) {
  const gear = nextGear()
  if (!gear) return null
  const missing = gear.price - money
  const name = t(gear.name).toLowerCase()
  return (
    <>
      <dl>
        <dt>{t(gear.name)}</dt>
        <dd>{formatMoney(gear.price)}</dd>
      </dl>
      <p className="goal-bar"><i style={{ scale: `${Math.min(1, money / gear.price)} 1` }} /></p>
      {missing > 0 && <p>{t('“Còn thiếu {amount} nữa là mua được {name}.”', { amount: formatMoney(missing), name })}</p>}
      {missing <= 0 && <p>{t('“Đủ tiền mua {name} rồi đó, mai ghé kệ nghen.”', { name })}</p>}
    </>
  )
}

/** Mây đọc sổ trước khi ngủ. */
export function SleepBook() {
  const day = useGame((state) => state.day)
  const money = useGame((state) => state.money)
  const hasBag = useGame((state) => state.bag.length > 0)
  const earned = earnedToday()
  return (
    <section className="sheet book">
      <h2>{t('Mây đọc sổ ngày {day}', { day })}</h2>
      <dl>
        <dt>{t('Hôm nay bán được')}</dt>
        <dd>{formatMoney(earned)}</dd>
        <dt>{t('Tiền đang có')}</dt>
        <dd>{formatMoney(money)}</dd>
      </dl>
      <Saving money={money} />
      {hasBag && <p>{t('Còn hàng chưa cân. Ngủ thì chị Ngân cân giùm, sáng lấy tiền.')}</p>}
      <div className="row">
        <button onClick={thenLook(closePanel)}>{t('Khoan đã')}</button>
        <button className="primary" autoFocus onClick={lieDown}>{t('Ngủ tới sáng')}</button>
      </div>
    </section>
  )
}

/** Tối dần, sang ngày lúc tối hẳn, rồi sáng lại. Bấm là qua luôn. */
export function Night() {
  const night = useDay((state) => state.night)
  const day = useGame((state) => state.day)
  if (!night) return null
  const isFalling = night === 'falling'
  const dawn = () => {
    sleep()
    setNight('rising')
  }
  const finish = thenLook(() => {
    if (isFalling) sleep()
    setNight(null)
  })
  return (
    <div className="night" data-night={night} onClick={finish} onAnimationEnd={isFalling ? dawn : finish}>
      <p>{isFalling ? t('Ngủ ngon') : t('Sáng ngày {day}', { day })}</p>
    </div>
  )
}
