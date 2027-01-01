/** Tên node trong diver.glb được bật tắt theo đồ đang mặc; body luôn hiện */
export const PARTS = ['skin', 'hands', 'shorts', 'gloves', 'mask', 'mask_old', 'snorkel', 'fins', 'belt', 'bag', 'tank', 'suit'] as const
export type Part = (typeof PARTS)[number]

/** Món trong economy.json làm hiện phần nào trên người. Kính mới (mask), ống thở, đai chì chưa có món nào bán nên chưa hiện */
const WORN: Record<string, Part> = {
  mask_old: 'mask_old',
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

/** Món có hình riêng trong gear-pro.glb, tên node trùng mã món; món đứng trước là món xịn hơn */
export const PRO = ['fins_pro', 'suit_dry', 'tank_twin', 'tank_big', 'bag_lift', 'bag_crate']

/** Phần nào của người mặc hình xịn nào, mỗi phần chỉ món xịn nhất */
export function proParts(owned: readonly string[]): Map<Part, string> {
  const pro = new Map<Part, string>()
  PRO.filter((id) => owned.includes(id)).forEach((id) => {
    if (!pro.has(WORN[id])) pro.set(WORN[id], id)
  })
  return pro
}

/** Chuyến lặn thử ở Vịnh Sương: thuyền cho mượn đủ đồ lặn bình */
const BORROWED: Part[] = ['suit', 'tank', 'mask', 'fins']

/** Các phần hiện trên người; đồ lặn bó che hết da nên tắt phần bên dưới cho khỏi lòi ra */
export function wornParts(owned: readonly string[], isTrial: boolean): Set<Part> {
  const worn = new Set<Part>(isTrial ? BORROWED : [])
  owned.forEach((id) => {
    if (WORN[id]) worn.add(WORN[id])
  })
  if (worn.has('mask')) worn.delete('mask_old')
  if (worn.has('suit')) {
    worn.delete('gloves')
    return worn
  }
  worn.add('skin').add('shorts')
  if (!worn.has('gloves')) worn.add('hands')
  return worn
}
