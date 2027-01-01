import { extraGoal, goalOf, useDay } from '../../game/day.ts'
import { openJob } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { t } from '../../i18n/i18n.ts'

/** Chuột bị khóa lúc đi và lúc lặn nên máy tính mở bảng bằng phím J. Gỡ nút là gỡ phím. */
function bindKey(node: HTMLElement | null) {
  if (!node) return
  const press = ({ code, repeat }: KeyboardEvent) => {
    if (code === 'KeyJ' && !repeat) openJob()
  }
  window.addEventListener('keydown', press)
  return () => window.removeEventListener('keydown', press)
}

/** Chỉ để đọc, lúc ngồi thuyền. */
export function GoalText() {
  const goal = goalOf()
  if (!goal) return null
  return <div className="goal-line"><span>{goal.text} <b>{goal.done}/{goal.need}</b></span></div>
}

/** Việc đang làm, ở bến và lúc lặn đều thấy: "Ốc hương 1/2". Bấm vào thì mở lại bảng việc. */
export function GoalLine() {
  useGame((state) => state.bag)
  useDay((state) => state.job)
  const goal = goalOf()
  if (!goal) return null
  const extra = extraGoal()
  return (
    <button className="goal-line" ref={bindKey} aria-label={t('Mở bảng việc')} data-done={goal.done >= goal.need} key={goal.done} onClick={openJob}>
      <kbd>J</kbd>
      <span>{goal.text} <b>{goal.done}/{goal.need}</b></span>
      {extra && <span>{t('Thêm: {done}/{need}', { done: extra.done, need: extra.need })}</span>}
    </button>
  )
}
