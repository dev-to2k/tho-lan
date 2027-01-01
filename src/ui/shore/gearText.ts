import type { CareerZone, Gear, GearGroup } from '../../game/career/types.ts'
import { BUSINESSES, GEAR, ZONE_NAMES, ZONE_REQUIRES } from '../../game/career/rules.ts'

/** Các nhóm đồ thay nhau theo cấp, theo thứ tự bày trên kệ. */
export const LADDERS: GearGroup[] = ['mask', 'tank', 'bag', 'fins', 'suit', 'boat']

const toPercent = (ratio: number) => Math.round(ratio * 100)

function formatAir(seconds: number) {
  return seconds < 60 ? `${seconds} giây` : `${Math.round(seconds / 60)} phút`
}

/** Đồ không có con số nào trong effect thì nói bằng lời. */
function describeWithoutNumbers(gear: Gear) {
  if (gear.id === 'tool_lure') return 'Dụ tôm ra khỏi hang'
  if (gear.group === 'mask') return gear.effect.clearVision ? 'Nhìn rõ dưới nước' : 'Rìa mắt nhòe khi ở dưới nước'
  if (gear.group === 'boat_repair') return 'Góp một phần để thuyền của cha ra khơi lại'
  return 'Đi biển được xa hơn'
}

/** Nói luôn món còn thiếu, để không ai mua thuyền xong mới biết cần thêm bình. */
function describeZone(zone: CareerZone, gear: Gear) {
  const others = GEAR.filter(({ id }) => id !== gear.id && ZONE_REQUIRES[zone].gear?.includes(id))
  const names = others.map(({ name }) => name.toLowerCase()).join(' và ')
  return names ? `Cùng ${names} thì ra được ${ZONE_NAMES[zone]}` : `Ra được ${ZONE_NAMES[zone]}`
}

/** Một dòng công dụng, so với món đang dùng nếu có. */
export function describeGear(gear: Gear, current?: Gear) {
  const { airMaxSec, bagKg, swimSpeed, lightRangeM, pinchMult, tankAirMult, unlocksZone, shiftTimeSec, warmth } = gear.effect
  const currentSpeed = current?.effect.swimSpeed
  const hired = BUSINESSES.find((business) => business.requires.gear?.includes(gear.id))
  const lines = [
    airMaxSec && `Ở dưới nước ${formatAir(airMaxSec)}`,
    bagKg && `Đựng được ${bagKg.toLocaleString('vi-VN')} kg`,
    swimSpeed && !currentSpeed && `Bơi ${swimSpeed.toLocaleString('vi-VN')} mét mỗi giây`,
    swimSpeed && currentSpeed && `Bơi nhanh hơn ${toPercent(swimSpeed / currentSpeed - 1)}%`,
    lightRangeM && `Soi sáng xa ${lightRangeM} mét`,
    pinchMult !== undefined && `Cua kẹp đỡ mất hơi ${toPercent(1 - pinchMult)}%`,
    shiftTimeSec && `Mỗi ca nín thở ${formatAir(shiftTimeSec)}`,
    warmth === 2 && 'Giữ ấm khi lặn biển lạnh',
    tankAirMult && `Bình hơi dùng lâu hơn ${toPercent(tankAirMult - 1)}%`,
    unlocksZone && describeZone(unlocksZone, gear),
    hired && `Mở được ${hired.name.toLowerCase()}`,
  ].filter(Boolean)
  return lines.length > 0 ? lines.join('. ') : describeWithoutNumbers(gear)
}
