import { formatMoney, pause } from '../../game/actions.ts'
import { canTravel, getDay, nextStep, useDay, type DayPart } from '../../game/day.ts'
import { openTravel, skipToSea } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { actionButton, bindStick, holdButton } from '../../input/input.ts'
import { knob, Prompt, Toast } from '../Hud.tsx'
import { GoalLine } from './GoalLine.tsx'
import { t } from '../../i18n/i18n.ts'

const partName = (part: DayPart, day: number) => ({ morning: t('Sáng ngày {day}', { day }), afternoon: t('Chiều ngày {day}', { day }), evening: t('Tối ngày {day}', { day }) })[part]

/** Việc nên làm kế, góc trên bên trái. */
function NextStep() {
  useDay((state) => state)
  const day = useGame((state) => state.day)
  const part = useDay((state) => state.part)
  const { text } = nextStep()
  return (
    <section className="next-step">
      <span>
        {partName(part, day)}
      </span>
      <strong key={text}>{text}</strong>
    </section>
  )
}

/** Chuột đang bị khóa để nhìn quanh nên máy tính cần phím. Làm ref của HUD: gỡ HUD là gỡ phím. */
function bindKeys(node: HTMLElement | null) {
  if (!node) return
  const press = ({ code, repeat }: KeyboardEvent) => {
    if (repeat || !canTravel()) return
    if (code === 'KeyG') openTravel()
    if (code === 'KeyR' && !getDay().isBack) skipToSea()
  }
  window.addEventListener('keydown', press)
  return () => window.removeEventListener('keydown', press)
}

/** Ngày đầu phải đi bộ cho biết đường, từ ngày hai mới cho đi thẳng. */
function TravelButtons() {
  const canLeave = useDay((state) => !state.isBack)
  useGame((state) => state.day)
  if (!canTravel()) return null
  return (
    <nav>
      <button onClick={openTravel}><kbd>G</kbd>{t('Đi nhanh')}</button>
      {canLeave && <button className="primary" onClick={skipToSea}><kbd>R</kbd>{t('Ra khơi luôn')}</button>}
    </nav>
  )
}

/** Chỗ cần tới nằm ngoài khung hình: mũi tên vàng ở mép bên phải quay. */
function FlagArrow() {
  const side = useDay((state) => state.flagSide)
  if (!side) return null
  return <i className="flag-arrow" data-side={side} role="img" aria-label={side === 'left' ? t('Quay sang trái') : t('Quay sang phải')} />
}

export function ShoreHud() {
  const money = useGame((state) => state.money)
  const action = useGame((state) => state.action)
  return (
    <div className="hud shore-hud" ref={bindKeys}>
      <div className="corner">
        <NextStep />
        <GoalLine />
        <TravelButtons />
      </div>
      <p className="sheet shore-money" key={money}>{formatMoney(money)}</p>
      <div className="top-buttons">
        <button className="round" aria-label={t('Tạm dừng')} onClick={pause} style={knob(2)} />
      </div>
      <FlagArrow />
      <Prompt />
      <div className="touch">
        <div className="stick" ref={bindStick}>
          <i />
        </div>
        <div className="pad">
          <button className="round pad-sprint" aria-label={t('Chạy')} {...holdButton('sprint')} style={knob(3)} />
          <button className="round pad-action" data-action={action ?? 'none'} {...actionButton()}>
            <span>{t('Làm')}</span>
          </button>
        </div>
      </div>
      <Toast />
    </div>
  )
}
