import { endVoyage, useDay } from '../../game/day.ts'

/** Thuyền đang chạy: gần như không có gì che cảnh, chỉ một nút bỏ qua. */
export function VoyageScreen() {
  const isOut = useDay((state) => state.part === 'morning')
  return (
    <main className="voyage">
      <p>{isOut ? 'Ra Bãi Rạn' : 'Về bến Gành Rạn'}</p>
      <button onClick={endVoyage}>{isOut ? 'Tới nơi luôn' : 'Về bến luôn'}</button>
    </main>
  )
}
