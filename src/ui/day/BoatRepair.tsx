import { useState } from 'react'
import { formatMoney } from '../../game/actions.ts'
import { gearOffer, useCareer } from '../../game/career/career.ts'
import type { Gear } from '../../game/career/types.ts'
import { nextBoatPart } from '../../game/day.ts'
import { closePanel, payForBoat, seeBoat } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { GearPicture } from '../pictures.tsx'
import { BoatFund } from '../shore/GearTab.tsx'
import { thenLook } from './thenLook.ts'
import { t } from '../../i18n/i18n.ts'

/** Nút góp, kèm lý do khi chưa góp được. */
function PayButton({ part, onPay }: { part: Gear; onPay: () => void }) {
  const money = useGame((state) => state.money)
  const offer = gearOffer(part.id)
  const note = { ready: t('Góp'), poor: t('còn thiếu {amount}', { amount: formatMoney(part.price - money) }) }
  return (
    <button className="price" disabled={offer.kind !== 'ready'} autoFocus={offer.kind === 'ready'} onClick={onPay}>
      {formatMoney(part.price)}
      <small>{offer.kind === 'locked' ? offer.reason : note[offer.kind as keyof typeof note]}</small>
    </button>
  )
}

/** Bên thuyền của cha: góp ba lần, mỗi lần thuyền lành thêm một bậc. */
export function BoatRepair() {
  const owned = useCareer((state) => state.gear)
  const [paid, setPaid] = useState<Gear | null>(null)
  const part = paid ?? nextBoatPart()
  if (!part) return null
  const pay = () => {
    if (payForBoat(part.id)) setPaid(part)
  }
  return (
    <section className="rack-one">
      <h2>{t(part.name)}</h2>
      <BoatFund owned={owned} />
      <div className="stand">
        <GearPicture id={part.id} />
        {paid && <p className="stamp">{t('Đã góp')}</p>}
      </div>
      <div className="row">
        <button className={paid ? 'primary' : undefined} autoFocus={paid !== null} onClick={thenLook(paid ? seeBoat : closePanel)}>{paid ? t('Ra xem thuyền') : t('Để sau')}</button>
        {!paid && <PayButton part={part} onPay={pay} />}
      </div>
    </section>
  )
}
