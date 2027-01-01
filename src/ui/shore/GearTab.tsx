import type { ReactNode } from 'react'
import type { Gear, GearGroup, GearId } from '../../game/career/types.ts'
import { buyGear, gearOffer, useCareer } from '../../game/career/career.ts'
import { GEAR } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { describeGear, LADDERS } from './gearText.ts'
import { GearPicture } from '../pictures.tsx'
import { formatShortMoney } from './money.ts'
import { OfferButton } from './OfferButton.tsx'
import { t } from '../../i18n/i18n.ts'

const MILLION = 1_000_000

const byTier = (a: Gear, b: Gear) => a.tier - b.tier
const sumPrice = (gears: Gear[]) => gears.reduce((sum, { price }) => sum + price, 0)
const listGroup = (group: GearGroup) => GEAR.filter((gear) => gear.group === group).sort(byTier)

/** Thuyền của cha góp nhiều lần: mỗi lần một vạch, đã góp thì vàng. */
function BoatFund({ owned }: { owned: GearId[] }) {
  const parts = GEAR.filter((gear) => gear.group === 'boat_repair' || gear.id === 'boat_wood')
  const total = sumPrice(parts)
  const paid = sumPrice(parts.filter((gear) => owned.includes(gear.id)))
  return (
    <>
      <p className="fund-text">
        {t('Góp {paid} trên {total}', { paid: paid / MILLION, total: formatShortMoney(total) })}
      </p>
      <div className="fund" aria-hidden="true">
        {parts.map((gear) => (
          <i key={gear.id} data-paid={owned.includes(gear.id)} />
        ))}
      </div>
    </>
  )
}

interface GearItemProps {
  gear: Gear
  current?: Gear
  ownedText: string
  verb?: string
  children?: ReactNode
}

/** Một món đứng trên kệ, thẻ giá treo dưới mép kệ. */
function GearItem({ gear, current, ownedText, verb = t('Mua'), children }: GearItemProps) {
  return (
    <li>
      <div>
        <h3>{t(gear.name)}</h3>
        {children ?? <p>{describeGear(gear, current)}</p>}
      </div>
      <GearPicture key={gear.id} id={gear.id} />
      <div className="tag-hook">
        <OfferButton
          offer={gearOffer(gear.id)}
          ownedText={ownedText}
          label={`${verb} ${t(gear.name)}`}
          verb={verb}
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
  if (next?.id === 'boat_wood' || next?.group === 'boat_repair') {
    return (
      <GearItem gear={next} ownedText="" verb={t('Góp')}>
        <BoatFund owned={owned} />
      </GearItem>
    )
  }
  if (next) return <GearItem gear={next} current={current} ownedText="" />
  return current && <GearItem gear={current} ownedText={t('Đã có')} />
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
