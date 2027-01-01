import type { ZoneId } from '../game/types'

/** Tên node trong diver.glb được bật tắt theo đồ đang mặc; body luôn hiện */
export const PARTS = ['skin', 'hands', 'shorts', 'gloves', 'mask', 'snorkel', 'fins', 'belt', 'bag', 'tank', 'suit'] as const
export type Part = (typeof PARTS)[number]

/** Món trong economy.json làm hiện phần nào trên người. Mặt nạ, ống thở, đai chì chưa có món nào bán nên chưa hiện */
const WORN: Record<string, Part> = {
  fins_basic: 'fins',
  fins_pro: 'fins',
  suit_wet: 'suit',
  suit_dry: 'suit',
  tool_gloves: 'gloves',
  bag_crate: 'bag',
  bag_lift: 'bag',
  tank_small: 'tank',
  tank_big: 'tank',
  tank_twin: 'tank',
}

/** Vịnh Sương là chuyến lặn thử: thuyền cho mượn đủ đồ lặn bình */
const BORROWED: Part[] = ['suit', 'tank', 'mask', 'fins']

/** Các phần hiện trên người; đồ lặn bó che hết da nên tắt phần bên dưới cho khỏi lòi ra */
export function wornParts(zone: ZoneId, owned: readonly string[]): Set<Part> {
  const worn = new Set<Part>(zone === 'zone_fjord' ? BORROWED : [])
  owned.forEach((id) => {
    if (WORN[id]) worn.add(WORN[id])
  })
  if (worn.has('suit')) {
    worn.delete('gloves')
    return worn
  }
  worn.add('skin').add('shorts')
  if (!worn.has('gloves')) worn.add('hands')
  return worn
}
