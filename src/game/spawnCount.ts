import { getCareer } from './career/career.ts'
import { openContract } from './career/rules.ts'
import type { CareerSpecies, CareerZone } from './career/types.ts'
import { todayPlan } from './day.ts'
import poc from './data/poc.json' with { type: 'json' }
import speciesData from './data/species.json' with { type: 'json' }

/** Nhiều nhất mà đơn hôm nay hay hợp đồng đang mở đòi ở vùng này. */
function wantedCount(zone: CareerZone, species: CareerSpecies) {
  const { order } = getCareer()
  const contract = openContract(getCareer())
  const fromOrder = order?.zone === zone && order.main.species === species ? order.main.count : 0
  const fromContract = contract?.zone === zone && contract.species === species ? contract.count : 0
  return Math.max(fromOrder, fromContract)
}

/** Demo chỉ chơi vài lượt nên theo poc.json để gặp tôm sớm; vùng poc.json không có thì theo species.json. */
function demoCount(zone: CareerZone, species: CareerSpecies) {
  const demo: Partial<Record<CareerSpecies, { count: number }>> = poc.species
  return zone === 'zone_reef' ? demo[species]?.count : undefined
}

/** Số con của một loài trong một lượt, theo species.json. Có đơn hay hợp đồng thì luôn dư ít nhất một con, để hụt một con vẫn còn đường sửa. */
export function spawnCount(zone: CareerZone, species: CareerSpecies) {
  const perDive: Partial<Record<CareerZone, number>> = speciesData.species[species].countPerDive
  const regular = perDive[zone] ?? 0
  if (!getCareer().active) return demoCount(zone, species) ?? regular
  const plan = todayPlan()
  const count = (plan.zone === zone ? plan.spawn?.[species] : undefined) ?? regular
  const wanted = wantedCount(zone, species)
  return wanted > 0 ? Math.max(count, wanted + 1) : count
}

/** Hợp đồng đang mở đòi con to thì lượt này chắc chắn có một con đủ cỡ. 0 là không đòi. */
export function guaranteedKg(zone: CareerZone, species: CareerSpecies) {
  const contract = getCareer().active ? openContract(getCareer()) : null
  return contract?.guaranteedSpawn && contract.zone === zone && contract.species === species ? contract.minKg : 0
}
