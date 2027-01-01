import type { Gear, GearGroup } from '../../game/career/types.ts'
import { BUSINESSES, ZONE_NAMES } from '../../game/career/rules.ts'
import { locale, t } from '../../i18n/i18n.ts'

/** Các nhóm đồ thay nhau theo cấp, theo thứ tự bày trên kệ. */
export const LADDERS: GearGroup[] = ['mask', 'tank', 'bag', 'fins', 'suit', 'boat']

const toPercent = (ratio: number) => Math.round(ratio * 100)

function formatAir(seconds: number) {
  return seconds < 60 ? t('{seconds} giây', { seconds }) : t('{minutes} phút', { minutes: Math.round(seconds / 60) })
}

/** Đồ không có con số nào trong effect thì nói bằng lời. */
function describeWithoutNumbers(gear: Gear) {
  if (gear.id === 'tool_lure') return t('Dụ tôm ra khỏi hang')
  if (gear.group === 'mask') return gear.effect.clearVision ? t('Nhìn rõ dưới nước') : t('Rìa mắt nhòe khi ở dưới nước')
  if (gear.group === 'boat_repair') return t('Góp một phần để thuyền của cha ra khơi lại')
  return t('Đi biển được xa hơn')
}

/** Một dòng công dụng, so với món đang dùng nếu có. */
export function describeGear(gear: Gear, current?: Gear) {
  const { airMaxSec, bagKg, swimSpeed, lightRangeM, pinchMult, tankAirMult, unlocksZone, shiftTimeSec, warmth } = gear.effect
  const currentSpeed = current?.effect.swimSpeed
  const hired = BUSINESSES.find((business) => business.requires.gear?.includes(gear.id))
  const lines = [
    airMaxSec && t('Ở dưới nước {time}', { time: formatAir(airMaxSec) }),
    bagKg && t('Đựng được {kg} kg', { kg: bagKg.toLocaleString(locale) }),
    swimSpeed && !currentSpeed && t('Bơi {speed} mét mỗi giây', { speed: swimSpeed.toLocaleString(locale) }),
    swimSpeed && currentSpeed && t('Bơi nhanh hơn {percent}%', { percent: toPercent(swimSpeed / currentSpeed - 1) }),
    lightRangeM && t('Soi sáng xa {distance} mét', { distance: lightRangeM }),
    pinchMult !== undefined && t('Cua kẹp đỡ mất hơi {percent}%', { percent: toPercent(1 - pinchMult) }),
    shiftTimeSec && t('Mỗi ca nín thở {time}', { time: formatAir(shiftTimeSec) }),
    warmth === 2 && t('Giữ ấm khi lặn biển lạnh'),
    tankAirMult && t('Bình hơi dùng lâu hơn {percent}%', { percent: toPercent(tankAirMult - 1) }),
    unlocksZone && t('Ra được {zone}', { zone: t(ZONE_NAMES[unlocksZone]) }),
    hired && t('Mở được {name}', { name: t(hired.name).toLowerCase() }),
  ].filter(Boolean)
  return lines.length > 0 ? lines.join('. ') : describeWithoutNumbers(gear)
}
