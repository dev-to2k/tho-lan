import { formatMoney, pause, toggleView } from '../../game/actions.ts'
import { nextStep, useDay, type DayPart } from '../../game/day.ts'
import { skipToSea } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { actionButton, bindStick, holdButton } from '../../input/input.ts'
import { Prompt, Toast } from '../Hud.tsx'
import { Icon } from '../icons.tsx'
import { GoalLine } from './GoalLine.tsx'

const PART_NAMES: Record<DayPart, string> = { morning: 'Sáng', afternoon: 'Chiều', evening: 'Tối' }

/** Việc nên làm kế, góc trên bên trái. */
function NextStep() {
  useDay((state) => state)
  const day = useGame((state) => state.day)
  const part = useDay((state) => state.part)
  useGame((state) => state.bag)
  const { text } = nextStep()
  return (
    <section className="next-step">
      <span>
        {PART_NAMES[part]} ngày {day}
      </span>
      <strong key={text}>{text}</strong>
      <GoalLine />
    </section>
  )
}

/** Ngày đầu phải đi bộ cho biết đường, từ ngày hai mới cho đi thẳng. */
function SkipButton() {
  const canSkip = useDay((state) => !state.isBack)
  const day = useGame((state) => state.day)
  if (!canSkip || day < 2) return null
  return (
    <button className="skip-walk" onClick={skipToSea}>
      Ra khơi luôn
    </button>
  )
}

export function ShoreHud() {
  const money = useGame((state) => state.money)
  const ready = useGame((state) => state.action !== null)
  const view = useGame((state) => state.view)
  return (
    <div className="hud shore-hud">
      <NextStep />
      <p className="shore-money" key={money}>{formatMoney(money)}</p>
      <div className="top-buttons">
        <button className="round" aria-label="Đổi góc nhìn" aria-pressed={view === 'third'} onClick={toggleView}>
          <Icon name="view" />
        </button>
        <button className="round" aria-label="Tạm dừng" onClick={pause}>
          <Icon name="pause" />
        </button>
      </div>
      <Prompt />
      <SkipButton />
      <div className="touch">
        <div className="stick" ref={bindStick}>
          <i />
        </div>
        <div className="pad">
          <button className="round pad-sprint" aria-label="Chạy" {...holdButton('sprint')}>
            <Icon name="sprint" />
          </button>
          <button className="round pad-action" data-ready={ready} {...actionButton()}>
            <Icon name="grab" />
            <span>Làm</span>
          </button>
        </div>
      </div>
      <Toast />
    </div>
  )
}
