import { getDay, nextStep, travelSpots, type SpotId } from '../../game/day.ts'
import { closePanel, goTo, skipToSea } from '../../game/dayActions.ts'
import { thenLook } from './thenLook.ts'

const SPOT_NAMES: Partial<Record<SpotId, string>> = {
  board: 'Bảng việc', scale: 'Cân chị Ba Ngân', shop: 'Kệ đồ nghề', boat: 'Thuyền ông Tư', beach: 'Bãi cạn', home: 'Nhà',
}

/** Chạm là tới. Chỗ nên tới kế được sơn đỏ. */
export function TravelList() {
  const next = nextStep().spot
  const canLeave = !getDay().isBack
  return (
    <div className="board travel">
      <h2 className="wood sign">Đi nhanh tới</h2>
      <div className="travel-spots">
        {travelSpots().map((spot) => (
          <button key={spot} className={spot === next ? 'wood plank' : 'wood plank brown'} autoFocus={spot === next} onClick={thenLook(() => goTo(spot))}>
            {SPOT_NAMES[spot]}
          </button>
        ))}
        {canLeave && <button className="wood plank teal" onClick={thenLook(skipToSea)}>Ra khơi luôn</button>}
      </div>
      <button className="skip" onClick={thenLook(closePanel)}>Thôi, đi bộ</button>
    </div>
  )
}
