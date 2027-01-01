import { getCareer } from './career/career.ts'
import { openContract } from './career/rules.ts'
import type { CareerSpecies, CareerZone } from './career/types.ts'
import speciesData from './data/species.json' with { type: 'json' }

/** Nhiều nhất mà đơn hôm nay hay hợp đồng đang mở đòi ở vùng này. */
function wantedCount(zone: CareerZone, species: CareerSpecies) {
  const { active, order } = getCareer()
  if (!active) return 0
  const contract = openContract(getCareer())
  const fromOrder = order?.zone === zone && order.main.species === species ? order.main.count : 0
  const fromContract = contract?.zone === zone && contract.species === species ? contract.count : 0
  return Math.max(fromOrder, fromContract)
}

/** Số con của một loài trong một lượt, theo species.json. Ít hơn số đơn đòi thì thêm cho đủ và dư một con. */
export function spawnCount(zone: CareerZone, species: CareerSpecies) {
  const perDive: Partial<Record<CareerZone, number>> = speciesData.species[species].countPerDive
  const count = perDive[zone] ?? 0
  const wanted = wantedCount(zone, species)
  return count < wanted ? wanted + 1 : count
}
