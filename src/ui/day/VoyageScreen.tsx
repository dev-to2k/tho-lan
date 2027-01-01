import { endVoyage, useDay } from '../../game/day.ts'
import { t } from '../../i18n/i18n.ts'

/** Thuyền đang chạy: gần như không có gì che cảnh, chỉ một nút bỏ qua. */
export function VoyageScreen() {
  const isOut = useDay((state) => !state.isBack)
  return (
    <main className="voyage">
      <p>{isOut ? t('Ra Bãi Rạn') : t('Về bến Gành Rạn')}</p>
      <button onClick={endVoyage}>{isOut ? t('Tới nơi luôn') : t('Về bến luôn')}</button>
    </main>
  )
}
