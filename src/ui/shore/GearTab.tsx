import type { Gear, GearGroup, GearId } from '../../game/career/types.ts'
import { buyGear, gearOffer, useCareer } from '../../game/career/career.ts'
import { GEAR } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { describeGear, LADDERS } from './gearText.ts'
import { GearPicture } from '../pictures.tsx'
import { OfferButton } from './OfferButton.tsx'
import { t } from '../../i18n/i18n.ts'

const byTier = (a: Gear, b: Gear) => a.tier - b.tier
const listGroup = (group: GearGroup) => GEAR.filter((gear) => gear.group === group).sort(byTier)

/** Một món đứng trên kệ, thẻ giá treo dưới mép kệ. */
function GearItem({ gear, current, ownedText }: { gear: Gear; current?: Gear; ownedText: string }) {
  return (
    <li>
      <div>
        <h3>{t(gear.name)}</h3>
        <p>{describeGear(gear, current)}</p>
      </div>
      <GearPicture key={gear.id} id={gear.id} />
      <div className="tag-hook">
        <OfferButton
          offer={gearOffer(gear.id)}
          ownedText={ownedText}
          label={t('Mua {name}', { name: t(gear.name) })}
          onBuy={() => buyGear(gear.id)}
        />
      </div>
    </li>
  )
}

/** Đồ thay nhau theo cấp: bày món kế tiếp, hết cấp thì bày món đang dùng. */
function LadderItem({ group, owned }: { group: GearGroup; owned: GearId[] }) {
  const ladder = listGroup(group)
  const current = ladder.findLast((gear) => owned.includes(gear.id))
  const better = ladder.find((gear) => gear.launch && gear.tier > (current?.tier ?? -1))
  // Thuyền của cha phải sửa từng phần rồi mới hạ thủy
  const repair = better?.id === 'boat_wood' ? listGroup('boat_repair').find((gear) => !owned.includes(gear.id)) : undefined
  const next = repair ?? better
  if (next) return <GearItem gear={next} current={current} ownedText="" />
  return current && <GearItem gear={current} ownedText={t('Món tốt nhất')} />
}

export function GearTab() {
  const owned = useCareer((state) => state.gear)
  useCareer((state) => state.chapter)
  useGame((state) => state.money)
  return (
    <ul className="rack">
      {LADDERS.map((group) => (
        <LadderItem key={group} group={group} owned={owned} />
      ))}
      {listGroup('tool').filter((gear) => gear.launch).map((gear) => (
        <GearItem key={gear.id} gear={gear} ownedText={t('Đang dùng')} />
      ))}
    </ul>
  )
}
