import { buyGear, chapterUp, openBusiness, payDebt } from '../../../src/audio/shore.ts'
import type { Cue } from './types.ts'
import { afterWarmUp } from './warmUp.ts'

const cues: Cue[] = [
  { name: 'mua-binh-hoi', label: 'Mua bình hơi', seconds: 2, play: (m) => buyGear(m, 'tank') },
  { name: 'mua-do-lan', label: 'Mua đồ lặn', seconds: 2, play: (m) => buyGear(m, 'suit') },
  { name: 'mua-tui-luoi', label: 'Mua túi, thùng lưới', seconds: 2, play: (m) => buyGear(m, 'bag') },
  { name: 'mua-chan-vit', label: 'Mua chân vịt', seconds: 2, play: (m) => buyGear(m, 'fins') },
  { name: 'mua-dung-cu', label: 'Mua dụng cụ nhỏ', seconds: 2, play: (m) => buyGear(m, 'tool') },
  { name: 'mua-thuyen', label: 'Mua thuyền', seconds: 2, play: (m) => buyGear(m, 'boat') },
  { name: 'mo-vua', label: 'Khai trương vựa hải sản', seconds: 3, play: (m) => openBusiness(m, 'biz_depot', 1) },
  { name: 'mo-doi-tho', label: 'Lập đội thợ lặn', seconds: 3, play: (m) => openBusiness(m, 'biz_diver', 1) },
  { name: 'nang-co-so', label: 'Nâng cơ sở lên cấp 5', seconds: 2, play: (m) => openBusiness(m, 'biz_depot', 5) },
  { name: 'tra-no', label: 'Trả bớt nợ', seconds: 1.5, play: (m) => payDebt(m, false) },
  { name: 'het-no', label: 'Trả hết nợ', seconds: 4, play: (m) => payDebt(m, true) },
  { name: 'len-chang-1', label: 'Lên chặng 1', seconds: 3, play: (m) => chapterUp(m, 'ch1') },
  { name: 'len-chang-4', label: 'Lên chặng 4', seconds: 4, play: (m) => chapterUp(m, 'ch4') },
  { name: 'len-chang-7', label: 'Lên chặng cuối: một tỷ đô', seconds: 5.5, play: (m) => chapterUp(m, 'ch7') },
]

export const shoreCues = cues.map(afterWarmUp)
