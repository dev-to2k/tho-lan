import { formatMoney } from '../../game/actions.ts'

const MILLION = 1_000_000
const BILLION = 1_000_000_000

/** Giữ tối đa 3 chữ số có nghĩa với số nhỏ. Làm tròn xuống để không báo dư tiền. */
function shorten(amount: number, unit: number) {
  const hundredths = Math.floor(amount / (unit / 100))
  const step = hundredths >= 10_000 ? 100 : 10
  const kept = hundredths < 1000 ? hundredths : Math.floor(hundredths / step) * step
  return (kept / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
}

/** "850 triệu", "1,25 tỷ", "25.000 tỷ", dưới 1 triệu thì ghi đủ. */
export function formatShortMoney(amount: number): string {
  if (amount < 0) return `-${formatShortMoney(-amount)}`
  if (amount >= BILLION) return `${shorten(amount, BILLION)} tỷ`
  if (amount >= MILLION) return `${shorten(amount, MILLION)} triệu`
  return formatMoney(amount)
}

/** Tiền mặt ở đầu trang: dưới 1 tỷ ghi đủ từng đồng. */
export const formatCash = (amount: number) => (amount < BILLION ? formatMoney(amount) : formatShortMoney(amount))

export const formatMult = (mult: number) => `×${mult.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`
