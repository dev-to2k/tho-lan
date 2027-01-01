import { alarmed, caught, escaped, hurt, poke, rattle, sold, upgraded } from '../../../src/audio/catch.ts'
import type { Cue } from './types.ts'
import { afterWarmUp } from './warmUp.ts'

const cues: Cue[] = [
  { name: 'choc-que', label: 'Chọc que dụ tôm', seconds: 1, play: poke },
  { name: 'tom-hoi-cang', label: 'Tôm bắt đầu lách cách', seconds: 1, play: (m) => rattle(m, 0.3) },
  { name: 'tom-cang-vua', label: 'Tôm lách cách căng vừa', seconds: 1, play: (m) => rattle(m, 0.6) },
  { name: 'tom-sap-chay', label: 'Tôm lách cách dồn, sắp chạy', seconds: 1, play: (m) => rattle(m, 0.95) },
  { name: 'giat-minh', label: 'Con vật giật mình', seconds: 1.5, play: alarmed },
  { name: 'tom-chay-mat', label: 'Tôm búng đuôi chạy mất', seconds: 2, play: (m) => escaped(m, 'green_lobster') },
  { name: 'cua-chay-mat', label: 'Cua bỏ đi', seconds: 2, play: (m) => escaped(m, 'king_crab') },
  { name: 'oc-tuot-tay', label: 'Ốc tuột tay', seconds: 1.5, play: (m) => escaped(m, 'top_shell') },
  { name: 'nhat-oc', label: 'Nhặt ốc', seconds: 2, play: (m) => caught(m, 'top_shell') },
  { name: 'bat-tom', label: 'Bắt được tôm', seconds: 2.5, play: (m) => caught(m, 'green_lobster') },
  { name: 'bat-cua', label: 'Bắt được king crab', seconds: 2.5, play: (m) => caught(m, 'king_crab') },
  { name: 'bi-kep', label: 'Bị cua kẹp', seconds: 1.5, play: hurt },
  { name: 'ban-it', label: 'Bán được ít tiền', seconds: 2.5, play: (m) => sold(m, 50_000) },
  { name: 'ban-vua', label: 'Bán được kha khá tiền', seconds: 3, play: (m) => sold(m, 1_000_000) },
  { name: 'ban-nhieu', label: 'Bán được nhiều tiền', seconds: 3.5, play: (m) => sold(m, 20_000_000) },
  { name: 'nang-cap', label: 'Mua nâng cấp', seconds: 2.5, play: upgraded },
]

export const catchCues = cues.map(afterWarmUp)
