// Hợp đồng chung giữa engine, gameplay và UI. Muốn đổi file này phải báo CTO.

export type SpeciesId = 'top_shell' | 'green_lobster' | 'blue_crab' | 'ornate_lobster' | 'king_crab'

export type UpgradeId = 'mask_old' | 'bag_net' | 'tool_lure' | 'fins_basic'

export type ZoneId = 'zone_reef' | 'zone_wall' | 'zone_fjord'

export type Phase =
  | 'loading'
  | 'title'
  | 'shore' // đi lại trên bến, sáng và chiều (bản ngày chơi)
  | 'voyage' // thuyền đang chạy giữa bến và chỗ lặn
  | 'surface' // nổi trên mặt nước, cạnh thuyền
  | 'diving'
  | 'market' // mở bảng bán hàng và nâng cấp trên thuyền
  | 'paused'
  | 'blackout' // hết oxy

export type Quality = 'low' | 'medium' | 'high'

export interface CatchItem {
  id: number
  species: SpeciesId
  weightKg: number
  damaged: boolean
}

export interface GameState {
  zone: ZoneId
  phase: Phase
  money: number
  day: number
  totalEarned: number
  oxygen: number // giây còn lại
  oxygenMax: number
  depth: number // mét, số dương
  bag: CatchItem[]
  bagCapacityKg: number
  upgrades: UpgradeId[]
  debt: number
  /** hệ số tiền bán của lượt này, 0.5 sau khi ngất */
  saleMult: number
  /** giây còn lại của ca lặn nín thở, engine trừ dần */
  shiftLeft: number
  /** Gợi ý theo ngữ cảnh ở giữa màn hình, do engine set */
  prompt: string | null
  /** 0..1 tiến độ giữ nút bắt, null khi không bắt */
  grabProgress: number | null
  /** 0..1 độ cảnh giác của con vật đang nhắm, null khi không có */
  alert: number | null
  /** việc nút hành động cảm ứng sẽ làm với con đang nhắm, do engine set */
  action: 'grab' | 'poke' | null
  /** hướng về thuyền so với hướng nhìn (radian, dương là bên phải), null thì ẩn kim */
  boatBearing: number | null
  lightOn: boolean
  view: 'first' | 'third'
  /** tự về góc thứ nhất khi lại gần con mồi */
  autoView: boolean
  quality: Quality
  muted: boolean
  /** góc nhìn ngang ở màn 16:9, độ */
  fov: number
  /** rung hình khi bị kẹp, sắp hết hơi */
  cameraShake: boolean
  /** nhòe rìa hình khi lặn mà chưa có kính */
  bareEyeBlur: boolean
}

/** Input đã chuẩn hóa từ bàn phím, chuột, cảm ứng. Engine đọc mỗi frame. */
export interface InputState {
  moveX: number // -1..1 trái/phải
  moveY: number // -1..1 lùi/tiến
  vertical: number // -1..1 chìm/nổi
  sprint: boolean
  /** nút bắt đang giữ */
  grab: boolean
  /** bơi nhẹ áp sát */
  sneak: boolean
  /** chọc que, engine đọc xong thì trả về false */
  poke: boolean
  /** pixel tích lũy từ frame trước, engine đọc xong thì reset về 0 */
  lookDX: number
  lookDY: number
}

/** Sự kiện engine bắn ra cho audio/UI */
export type GameEvent =
  | { type: 'breath'; phase: 'in' | 'out' }
  | { type: 'enterWater' }
  | { type: 'exitWater' }
  | { type: 'caught'; item: CatchItem }
  | { type: 'escaped'; species: SpeciesId; reason: string }
  | { type: 'poke' }
  | { type: 'alarmed' }
  | { type: 'hurt' }
  | { type: 'blackout' }
  | { type: 'sold'; amount: number }
  | { type: 'upgraded'; id: UpgradeId }
  | { type: 'step'; ground: 'wood' | 'sand' | 'wade'; isRunning: boolean }
  | { type: 'jobTaken' }
  | { type: 'jobResult'; isDone: boolean; hasBonus: boolean }
  | { type: 'scaleTurn'; species: SpeciesId; seconds: number }
  | { type: 'scaleStop' }
  | { type: 'sleep' }
  | { type: 'newDay' }
  | { type: 'openingScale' }
  | { type: 'titleShown' }
  | { type: 'boatRepaired'; part: 1 | 2 | 3 }
