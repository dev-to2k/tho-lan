import { getDay, hasFatherBoat, nextStep, travelSpots, type SpotId } from '../../game/day.ts'
import { closePanel, goTo, skipToSea } from '../../game/dayActions.ts'
import { thenLook } from './thenLook.ts'
import { t } from '../../i18n/i18n.ts'

const SPOT_NAMES: Partial<Record<SpotId, string>> = {
  board: t('Bảng việc'), scale: t('Cân chị Ba Ngân'), shop: t('Kệ đồ nghề'), boat: t('Thuyền ông Tư'), beach: t('Bãi cạn'), home: t('Nhà'), father_boat: t('Thuyền của cha'),
}

/** Chạm là tới. Chỗ nên tới kế được sơn đỏ. */
export function TravelList() {
  const next = nextStep().spot
  const canLeave = !getDay().isBack
  return (
    <section className="board travel">
      <h2>{t('Đi nhanh tới')}</h2>
      <div>
        {travelSpots().map((spot) => (
          <button key={spot} className={spot === next ? 'primary' : undefined} autoFocus={spot === next} onClick={thenLook(() => goTo(spot))}>
            {spot === 'boat' && hasFatherBoat() ? SPOT_NAMES.father_boat : SPOT_NAMES[spot]}
          </button>
        ))}
        {canLeave && <button className="price" onClick={thenLook(skipToSea)}>{t('Ra khơi luôn')}</button>}
      </div>
      <button onClick={thenLook(closePanel)}>{t('Thôi, đi bộ')}</button>
    </section>
  )
}
