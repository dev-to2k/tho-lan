// Bong bóng thật: studio/design/data/vat-ly.json, mục bubbles. Không import three.js.

/** Bán kính nở mấy lần khi áp suất đổi từ `from` sang `to` (mét nước): thể tích tỉ lệ nghịch áp suất */
export function bubbleSwell(from: number, to: number) {
  return Math.cbrt(from / to)
}

/** Tốc độ nổi (m/s) theo bán kính (m): bọt to lên nhanh hơn bọt nhỏ */
export function bubbleRise(radius: number) {
  return Math.min(Math.max(0.71 * Math.sqrt(9.81 * 2 * radius), 0.22), 0.7)
}
