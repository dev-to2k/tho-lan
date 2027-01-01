import { skipVoyage, useDay } from '../../game/day.ts'
import { GoalText } from './GoalLine.tsx'
import { t } from '../../i18n/i18n.ts'

/** Thuyền đang chạy, rồi Bảy mặc đồ: gần như không có gì che cảnh, chỉ một nút bỏ qua. */
export function VoyageScreen() {
  const isOut = useDay((state) => !state.isBack)
  const dressing = useDay((state) => state.dressing)
  if (dressing) {
    return (
      <main className="voyage">
        <GoalText />
        <p key={dressing}>{t('Mặc đồ: {name}', { name: t(dressing).toLowerCase() })}</p>
        <button onClick={skipVoyage}>{t('Xuống nước luôn')}</button>
      </main>
    )
  }
  return (
    <main className="voyage">
      <GoalText />
      <p>{isOut ? t('Ra Bãi Rạn') : t('Về bến Gành Rạn')}</p>
      <button onClick={skipVoyage}>{isOut ? t('Tới nơi luôn') : t('Về bến luôn')}</button>
    </main>
  )
}
