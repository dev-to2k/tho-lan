import { endVoyage, useDay } from '../../game/day.ts'

/** Thuyền đang chạy: gần như không có gì che cảnh, chỉ một nút bỏ qua. */
export function VoyageScreen() {
  const isOut = useDay((state) => !state.isBack)
  return (
    <main className="voyage">
      <p className="wood sign">{isOut ? 'Ra Bãi Rạn' : 'Về bến Gành Rạn'}</p>
      <button className="wood plank brown" onClick={endVoyage}>{isOut ? 'Tới nơi luôn' : 'Về bến luôn'}</button>
    </main>
  )
}
