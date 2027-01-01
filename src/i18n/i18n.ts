// Chữ tiếng Việt trong code là bản gốc và cũng là khóa tra. Câu chưa dịch thì hiện nguyên tiếng Việt.

const KEY = 'tho-lan.lang'
export type Lang = 'vi' | 'en'

function savedLang(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null // trình duyệt chặn lưu
  }
}

/** #en hoặc ?en=1 trên địa chỉ thắng lựa chọn đã lưu. Link artifact chỉ giữ phần sau dấu thăng nên nhận cả hai. */
function pickLang(): Lang {
  const { search = '', hash = '' } = globalThis.location ?? {}
  const forced = /[?#&](en|vi)\b/.exec(search + hash)?.[1]
  return (forced ?? savedLang()) === 'en' ? 'en' : 'vi'
}

export const lang = pickLang()

// Người chơi tiếng Việt không phải tải bản dịch
const words: Record<string, string> = lang === 'en' ? (await import('./en.ts')).default : {}

/** t('Còn {count} con', { count: 2 }) */
export function t(text: string, values: Record<string, string | number> = {}): string {
  return (words[text] ?? text).replace(/\{(\w+)\}/g, (slot, name: string) => String(values[name] ?? slot))
}

export const locale = lang === 'vi' ? 'vi-VN' : 'en-US'

/** 1,25 ở tiếng Việt, 1.25 ở tiếng Anh */
export const formatNumber = (value: number, digits: number) =>
  value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** Đổi ngôn ngữ thì tải lại trang, vì nhiều chữ đã dựng sẵn từ lúc mở game. */
export function setLang(next: Lang) {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // không lưu được thì lần sau mở lại bằng tiếng Việt
  }
  location.hash = location.hash.replace(/[#&](en|vi)\b/, '')
  location.reload()
}
