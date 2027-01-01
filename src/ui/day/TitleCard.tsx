import { markTitled, useDay } from '../../game/day.ts'
import { emit, useGame } from '../../game/store.ts'

/** Lần chúi xuống nước đầu tiên của ván mới: tên game hiện lên rồi tan vào nước. */
export function TitleCard() {
  const isDiving = useGame((state) => state.phase === 'diving')
  const isFirst = useDay((state) => state.active && state.plan.id === 'job_day1' && !state.titled)
  if (!isDiving || !isFirst) return null
  return (
    <h1 className="title-card" onAnimationStart={() => emit({ type: 'titleShown' })} onAnimationEnd={markTitled}>
      Thợ Lặn
    </h1>
  )
}
