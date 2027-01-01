import { formatMoney } from '../../game/actions.ts'
import { earnedToday, nextGear, setNight, useDay } from '../../game/day.ts'
import { closePanel, lieDown, sleep } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { thenLook } from './thenLook.ts'

/** Để dành tới đâu rồi cho món đồ kế tiếp. */
function Saving({ money }: { money: number }) {
  const gear = nextGear()
  if (!gear) return null
  const missing = gear.price - money
  const name = gear.name.toLowerCase()
  return (
    <>
      <div className="saving">
        <span>{gear.name}</span>
        <b>{formatMoney(gear.price)}</b>
        <i><i style={{ scale: `${Math.min(1, money / gear.price)} 1` }} /></i>
      </div>
      {missing > 0 && <p>“Còn thiếu <b>{formatMoney(missing)}</b> nữa là mua được {name}.”</p>}
      {missing <= 0 && <p>“Đủ tiền mua {name} rồi đó, mai ghé kệ nghen.”</p>}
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
    <div className="board">
      <div className="slip book">
        <h2>Mây đọc sổ <small>Ngày {day}</small></h2>
        <dl>
          <dt>Hôm nay bán được</dt>
          <dd>{formatMoney(earned)}</dd>
          <dt>Tiền đang có</dt>
          <dd>{formatMoney(money)}</dd>
        </dl>
        <Saving money={money} />
        {hasBag && <p>Còn hàng chưa cân. Ngủ thì chị Ngân cân giùm, sáng lấy tiền.</p>}
      </div>
      <div className="plank-row">
        <button className="wood plank brown" onClick={thenLook(closePanel)}>Khoan đã</button>
        <button className="wood plank" autoFocus onClick={lieDown}>Ngủ tới sáng</button>
      </div>
    </div>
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
      <p>{isFalling ? 'Ngủ ngon' : `Sáng ngày ${day}`}</p>
    </div>
  )
}
