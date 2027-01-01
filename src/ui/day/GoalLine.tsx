import { goalOf, useDay } from '../../game/day.ts'
import { useGame } from '../../game/store.ts'
import './day.css'

/** Một dòng đơn hàng lúc đang lặn: "Ốc hương 1/2". */
export function GoalLine() {
  useGame((state) => state.bag)
  useDay((state) => state.job)
  const goal = goalOf()
  if (!goal) return null
  return (
    <p className="goal-line" data-done={goal.done >= goal.need} key={goal.done}>
      {goal.text} <b>{goal.done}/{goal.need}</b>
    </p>
  )
}
