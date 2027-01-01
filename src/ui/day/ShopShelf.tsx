import { useState } from 'react'
import { formatMoney } from '../../game/actions.ts'
import type { Gear } from '../../game/career/types.ts'
import { starterGear } from '../../game/day.ts'
import { buyStarter, leaveShop } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { GearPicture } from '../pictures.tsx'
import { describeGear } from '../shore/gearText.ts'
import { thenLook } from './thenLook.ts'
import { t } from '../../i18n/i18n.ts'

const GIFT_LINE = t('Ông Tư tặng cây que tre: từ giờ dụ được tôm ra khỏi hang.')

/** Kệ trước khi có túi: chỉ bày đúng món kế tiếp. */
export function ShopShelf() {
  const money = useGame((state) => state.money)
  const [bought, setBought] = useState<{ gear: Gear; hasGift: boolean } | null>(null)
  const gear = bought?.gear ?? starterGear()
  if (!gear) return null
  const missing = gear.price - money
  const buy = () => {
    const hasGift = buyStarter(gear.id as 'mask_old' | 'bag_net')
    setBought({ gear, hasGift })
  }
  return (
    <section className="rack-one">
      <h2>{t(gear.name)}</h2>
      <p>{bought?.hasGift ? GIFT_LINE : describeGear(gear)}</p>
      <div className="stand">
        <GearPicture id={gear.id} />
        {bought?.hasGift && <GearPicture id="tool_lure" />}
        {bought && <p className="stamp">{t('Đã mua')}</p>}
      </div>
      <div className="row">
        <button className={bought ? 'primary' : undefined} autoFocus={bought !== null || missing > 0} onClick={thenLook(leaveShop)}>{t('Ra bến')}</button>
        {!bought && (
          <button className="price" disabled={missing > 0} autoFocus={missing <= 0} onClick={buy}>
            {formatMoney(gear.price)}
            <small>{missing > 0 ? t('còn thiếu {amount}', { amount: formatMoney(missing) }) : t('Mua')}</small>
          </button>
        )}
      </div>
    </section>
  )
}
