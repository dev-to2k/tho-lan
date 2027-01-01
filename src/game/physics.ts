import data from './data/physics.json' with { type: 'json' }
import type { BodySpec } from '../rust/physics.ts'
import type { CatchItem, InputState } from './types.ts'

const { sea, body, drag, game20, trim } = data
const sinkShare: Record<string, number> = data.bagWeight.submergedFraction

/** Món tốt nhất đang có, bảng xếp từ kém tới tốt */
const best = <T,>(table: Record<string, T>, owned: readonly string[], none: string) =>
  table[Object.keys(table).filter((id) => owned.includes(id)).at(-1) ?? none]

/** Cân của túi hàng ở dưới nước, kg */
function bagWeight(bag: CatchItem[], owned: readonly string[]) {
  if (owned.includes('bag_lift')) return 0
  return bag.reduce((sum, { species, weightKg }) => sum + weightKg * (sinkShare[species] ?? sinkShare.default), 0)
}

function shares({ sneak, grab }: Pick<InputState, 'sneak' | 'grab'>) {
  if (grab) return { buoyancyShare: game20.buoyancyShareGrab, currentShare: game20.currentShareGrab }
  if (sneak) return { buoyancyShare: game20.buoyancyShareSneak, currentShare: game20.currentShareSneak }
  return { buoyancyShare: game20.buoyancyShare, currentShare: game20.currentShare }
}

/** Thân thợ lặn theo đồ đang mặc và túi hàng. Số ở data/physics.json, do phòng thiết kế giữ */
export function bodySpec(owned: readonly string[], bag: CatchItem[], keys: Pick<InputState, 'sneak' | 'grab'>): BodySpec {
  const suit = best(data.suits, owned, 'suit_none')
  const tank = best(data.tanks, owned, 'tank_none')
  const weight = body.massKg + suit.massKg + suit.leadKg
  const dragSwim = best(drag.cdaForwardM2, owned, 'tank_none') * (owned.includes('suit_dry') ? drag.suitDryMult : 1)
  return {
    mass: (weight + tank.massKg + tank.gasKg) * (1 + body.addedMassForward),
    // có bình thì khí trong áo phao coi như bằng một lá phổi đầy
    gas: body.lungFullL + suit.gasL,
    // bình do áo phao bù nên không tính vào đây
    deadWeight: weight + bagWeight(bag, owned) - suit.fixedLiftKg - (sea.rho / 1000) * body.solidVolumeL,
    dragSwim,
    dragRest: keys.sneak ? drag.cdaReleaseSneakM2 : dragSwim * drag.cdaReleaseMult,
    jacketLag: tank.massKg > 0 ? trim.lagSec : 0,
    startPush: game20.startThrustMult,
    hold: game20.holdNewton,
    ...shares(keys),
  }
}
