import { t } from '../i18n/i18n.ts'

/** Lặn bình qua độ sâu này thì lúc lên phải dừng */
export const STOP_TRIGGER_DEPTH = 15
export const STOP_BAND_TOP = 4
export const STOP_BAND_BOTTOM = 6
export const STOP_SECONDS = 10
/** Bỏ qua thì hôm sau bình chỉ còn chừng này */
export const NEXT_DAY_AIR_FACTOR = 0.7

/** Nhắc từ 10 m: bơi lên 1,4-3 m/s thì còn 1,3-3 giây để đọc và hãm trước khi vào khoảng 4-6 m */
const PROMPT_DEPTH = 10
const REMINDER_SECONDS = 4
/** chậm hơn mức này (m/s) là đang lơ lửng, không phải đang lên */
const RISING_SPEED = 0.2
/** khớp với Player.atSurface */
const SURFACE_DEPTH = 0.12

/** Luật nổi chậm khi có bình: qua 15 m thì phải dừng ở 4-6 m tổng cộng 10 giây. Lặn nín thở không dính luật này. */
export class SafetyStop {
  /** đã lên tới mặt nước mà chưa dừng đủ, giữ nguyên tới lần reset sau */
  missed = false
  private hasTank = false
  private required = false
  private rising = false
  private stopLeft = STOP_SECONDS
  private reminderLeft = 0
  private lastDepth = 0

  constructor(hasTank: boolean) {
    this.reset(hasTank)
  }

  reset(hasTank: boolean) {
    this.hasTank = hasTank
    this.missed = false
    this.required = false
    this.rising = false
    this.stopLeft = STOP_SECONDS
    this.reminderLeft = 0
    this.lastDepth = 0
  }

  update(dt: number, depth: number) {
    if (!this.hasTank || this.missed || dt <= 0) return
    this.rising = this.lastDepth - depth > RISING_SPEED * dt
    this.lastDepth = depth
    this.reminderLeft = Math.max(0, this.reminderLeft - dt)
    if (depth > STOP_TRIGGER_DEPTH) return this.requireStop()
    if (!this.required) return
    if (depth >= STOP_BAND_TOP && depth <= STOP_BAND_BOTTOM) this.stopLeft -= dt
    // phần lẻ của phép trừ dồn không được bắt chờ thêm một khung hình
    if (this.stopLeft <= 1e-6) this.required = false
    else if (depth < SURFACE_DEPTH) this.missed = true
  }

  /** Xuống lại dưới 15 m thì phải dừng lại từ đầu, kể cả khi đã dừng đủ hay mới dừng dở */
  private requireStop() {
    if (!this.required) this.reminderLeft = REMINDER_SECONDS
    this.required = true
    this.stopLeft = STOP_SECONDS
  }

  prompt(depth: number): string | null {
    if (!this.required || this.missed) return null
    const arriving = this.rising && depth <= PROMPT_DEPTH
    // dấu cách cứng sau dấu hai chấm: dấu cách thường thì HUD tưởng "Dừng ở 5 m" là tên phím
    if (arriving || depth <= STOP_BAND_BOTTOM) return `${t('Dừng ở 5 m')}:\u00a0${t('{seconds} giây', { seconds: Math.ceil(this.stopLeft - 1e-6) })}`
    return this.reminderLeft > 0 ? t('Lúc lên nhớ dừng ở 5 m') : null
  }
}
