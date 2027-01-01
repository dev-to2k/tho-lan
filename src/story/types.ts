import type { Player } from '../engine/player.ts'
import type { Creature } from '../world/creatures.ts'

// Hợp đồng chung của phần cốt truyện. Lời thoại nằm ở data/*.json, do phòng thiết kế giữ: chép nguyên, không sửa tay.

export type SpeakerId = 'narrator' | 'npc_tu' | 'npc_ngan' | 'npc_may' | 'npc_hai' | 'npc_erik'

export interface Line {
  speaker: SpeakerId
  text: string
  /** chặng cuối còn nói câu này, tính cả chặng ấy */
  untilChapter?: string
}

export interface Scene {
  id: string
  trigger: string
  target: string | null
  once: boolean
  priority: number
  lines: Line[]
}

export interface Bark {
  id: string
  situation: string
  target: string | null
  speaker: SpeakerId
  lines: string[]
  untilChapter?: string
  /** chỉ nói sau khi cảnh này đã phát */
  requiresScene?: string
}

export interface TutorialStep {
  id: string
  hint: string
  hintTouch?: string
  /** thay cho hint khi chưa có thuyền, phải bơi vào bờ */
  hintWade?: string
  voiceWade?: string
  voice?: string
  /** ai nói voice, không ghi thì là npc_tu */
  speaker?: SpeakerId
  /** món phải có thì bước mới hiện */
  needs?: string
}

/** Nút cần làm nổi ở màn bán hàng */
export type Coach = 'sell' | 'buy' | 'next_day'

/** Phần của Game mà cốt truyện đọc, không bao giờ ghi vào */
export interface StoryGame {
  player: Pick<Player, 'position' | 'yaw' | 'pitch' | 'speed' | 'atSurface'>
  world: { creatures: Pick<Creature, 'species' | 'prey' | 'visible'>[] }
}
