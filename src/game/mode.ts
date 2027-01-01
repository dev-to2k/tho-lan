/**
 * Mở trang là vào trọn ngày ở bến. Bản chơi nhanh: #nhanh hoặc ?nhanh, bản đầy đủ không có bến: #full hoặc ?full=1.
 * Không có địa chỉ (bài kiểm chạy bằng node) thì là bản nhanh.
 */
const address = globalThis.location
export const isDayMode = address !== undefined && !/[?#&](nhanh|full)\b/.test(address.search + address.hash)

/** Đổi giữa bản chơi nhanh và trọn ngày ở bến. Hai bản lưu ván riêng nên không mất gì. */
export function switchDayMode() {
  location.hash = isDayMode ? 'nhanh' : ''
  location.reload()
}
