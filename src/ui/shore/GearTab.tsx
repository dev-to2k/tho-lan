import type { Gear, GearGroup, GearId } from '../../game/career/types.ts'
import { buyGear, gearOffer, useCareer } from '../../game/career/career.ts'
import { GEAR } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { describeGear, GROUPS } from './gearText.ts'
import { OfferButton } from './OfferButton.tsx'

/** Món chưa có hình thì ẩn khung ảnh. */
function GearImage({ id }: { id: GearId }) {
  return <img src={`./assets/ui/gear/${id}.webp`} alt="" onError={(event) => (event.currentTarget.hidden = true)} />
}

const byTier = (a: Gear, b: Gear) => a.tier - b.tier
const listGroup = (group: GearGroup) => GEAR.filter((gear) => gear.group === group).sort(byTier)

function GearOffer({ gear, current }: { gear: Gear; current?: Gear }) {
  return (
    <div className="deal">
      <GearImage key={gear.id} id={gear.id} />
      <div>
        <h4>{gear.name}</h4>
        <p>{describeGear(gear, current)}</p>
      </div>
      <OfferButton
        offer={gearOffer(gear.id)}
        ownedText="Đang dùng"
        label={`Mua ${gear.name}`}
        onBuy={() => buyGear(gear.id)}
      />
    </div>
  )
}

/** Đồ thay nhau theo cấp: món đang dùng rồi tới món kế tiếp. */
function LadderGroup({ group, title, owned }: { group: GearGroup; title: string; owned: GearId[] }) {
  const ladder = listGroup(group)
  const current = ladder.findLast((gear) => owned.includes(gear.id))
  const better = ladder.find((gear) => gear.launch && gear.tier > (current?.tier ?? -1))
  // Thuyền của cha phải sửa từng phần rồi mới hạ thủy
  const repair = better?.id === 'boat_wood' ? listGroup('boat_repair').find((gear) => !owned.includes(gear.id)) : undefined
  const next = repair ?? better
  return (
    <li className="card">
      <h3>{title}</h3>
      <p className="using">
        {current ? <>Đang dùng: <b>{current.name}</b>. {describeGear(current)}</> : 'Chưa có'}
      </p>
      {next && <GearOffer gear={next} current={current} />}
      {!next && <p className="maxed">Đã là món tốt nhất</p>}
    </li>
  )
}

/** Dụng cụ dùng cùng lúc, nên liệt kê hết. */
function ToolGroup({ title }: { title: string }) {
  return (
    <li className="card">
      <h3>{title}</h3>
      {listGroup('tool').filter((gear) => gear.launch).map((gear) => (
        <GearOffer key={gear.id} gear={gear} />
      ))}
    </li>
  )
}

export function GearTab() {
  const owned = useCareer((state) => state.gear)
  useCareer((state) => state.chapter)
  useGame((state) => state.money)
  return (
    <ul className="cards">
      {GROUPS.map(([group, title]) => {
        if (group === 'tool') return <ToolGroup key={group} title={title} />
        return <LadderGroup key={group} group={group} title={title} owned={owned} />
      })}
    </ul>
  )
}
