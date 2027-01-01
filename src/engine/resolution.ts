/** Chậm hơn mốc này thì hạ độ phân giải: mục tiêu là 33 ms mỗi khung, chừa chút dao động */
const SLOW_SEC = 1 / 28
/** Nhanh hơn mốc này mới dám tăng lại */
const FAST_SEC = 1 / 45
const WINDOW = 45
const STEP = 0.85
/** Chạy êm chừng này lượt đo (khoảng 20 giây) thì cho thử lại mức cũ, phòng khi lần trước chậm vì đang tải */
const RETRY_AFTER = 14
/** Khung dài hơn là do đang tải hoặc vừa chuyển trang, không phải máy yếu */
const HITCH_SEC = 0.25

/** Độ phân giải tự tăng giảm theo tốc độ máy. Trả về điểm ảnh vẽ trên mỗi điểm ảnh CSS. */
export class AdaptiveResolution {
  private times: number[] = []
  private ratio: number
  private max: number
  private min: number
  /** mức vừa thử mà không chạy nổi, khỏi thử lại hoài */
  private ceiling: number
  private calm = 0

  constructor(max: number) {
    this.max = max
    // màn điện thoại không xuống dưới 1 điểm ảnh CSS; máy tính màn thường thì được lùi tới 0,6
    this.min = Math.min(1, max * 0.6)
    this.ratio = max
    this.ceiling = max
  }

  get value() {
    return this.ratio
  }

  /** Phần độ nét đang giữ so với mức cao nhất của máy, 0 tới 1 */
  get share() {
    return this.ratio / this.max
  }

  /** Gọi mỗi khung. Trả về true khi độ phân giải vừa đổi */
  sample(seconds: number) {
    if (seconds <= 0 || seconds > HITCH_SEC) return false
    this.times.push(seconds)
    if (this.times.length < WINDOW) return false
    const median = this.times.sort((a, b) => a - b)[WINDOW >> 1]
    this.times = []
    return this.change(this.nextRatio(median))
  }

  private nextRatio(median: number) {
    if (median > SLOW_SEC) {
      this.calm = 0
      this.ceiling = Math.max(this.min, this.ratio * 0.98)
      return Math.max(this.min, this.ratio * STEP)
    }
    if (median >= FAST_SEC) return this.ratio
    this.calm += 1
    if (this.calm > RETRY_AFTER) {
      this.calm = 0
      this.ceiling = this.max
    }
    const higher = Math.min(this.max, this.ratio / STEP)
    return higher <= this.ceiling ? higher : this.ratio
  }

  private change(next: number) {
    if (Math.abs(next - this.ratio) < 0.01) return false
    this.ratio = next
    return true
  }
}
