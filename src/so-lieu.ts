import { onEvent, getState } from './game/store'

// Gửi về cùng trang web, không có mã người chơi. Danh sách việc được gửi phải khớp deploy/worker.js
type Event = 'mo_trang' | 'mo_game' | 'roi_trang' | 'bat_con_dau' | 'ban_lan_dau' | 'het_hoi' | 'hieu_nang' | 'loi'

const MAX_ERRORS = 5
const FIRST_DAY_KEY = 'tho-lan.ngay-dau'
const sent = new Set<string>()
const errors = new Set<string>()

export function report(event: Event, value = 0, detail = '') {
  const device = window.matchMedia('(pointer: coarse)').matches ? 'dien_thoai' : 'may_tinh'
  const version = import.meta.env.VITE_PHIEN_BAN ?? 'chua_ro'
  navigator.sendBeacon('/api/su-kien', JSON.stringify({ event, value, detail, device, version, quality: getState().quality }))
}

function reportOnce(event: Event) {
  if (sent.has(event)) return
  sent.add(event)
  report(event)
}

/** Cùng một lỗi chỉ gửi một lần, mỗi lượt chơi tối đa 5 lỗi khác nhau */
export function reportError(error: unknown) {
  const detail = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
  if (errors.has(detail) || errors.size >= MAX_ERRORS) return
  errors.add(detail)
  report('loi', 0, detail.slice(0, 1000))
}

/** Số ngày từ lần chơi đầu: 0 là người mới, 1 là quay lại hôm sau, -1 khi trình duyệt chặn lưu trữ */
function daysSinceFirstPlay() {
  const today = Math.floor(Date.now() / 86_400_000)
  try {
    const first = Number(localStorage.getItem(FIRST_DAY_KEY) ?? today)
    localStorage.setItem(FIRST_DAY_KEY, String(first))
    return today - first
  } catch {
    return -1
  }
}

/** Gọi một lần ở đầu boot() */
export function watchGame() {
  report('mo_trang', daysSinceFirstPlay())
  window.addEventListener('pagehide', () => report('roi_trang', Math.round(performance.now() / 1000)))
  window.addEventListener('error', (e) => reportError(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason))
  onEvent((e) => {
    if (e.type === 'caught') reportOnce('bat_con_dau')
    if (e.type === 'sold') reportOnce('ban_lan_dau')
    if (e.type === 'blackout') report('het_hoi')
  })
}
