import { useState } from 'react'
import { formatMoney } from '../../game/actions.ts'
import type { Gear } from '../../game/career/types.ts'
import { starterGear } from '../../game/day.ts'
import { buyStarter, leaveShop } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { describeGear } from '../shore/gearText.ts'
import { thenLook } from './thenLook.ts'

/** Kính lặn cũ chưa có ảnh dựng, vẽ tạm. */
function MaskDrawing() {
  return (
    <svg viewBox="0 12 220 97" preserveAspectRatio="xMidYMax" aria-hidden="true">
      <path d="M20 58C2 42 8 20 40 24M200 58c18-16 12-38-20-34" fill="none" stroke="#1b1f22" strokeWidth="11" strokeLinecap="round" />
      <path d="M36 20h148q20 0 20 24v26q0 34-34 36-24 2-34-14l-10-14q-16-12-32 0l-10 14q-10 16-34 14-34-2-34-36V44q0-24 20-24z" fill="#23292d" stroke="#0d1012" strokeWidth="3" />
      <path d="M42 34h46q12 0 12 14v10q0 30-30 32-36 2-36-26V46q0-12 8-12zM178 34h-46q-12 0-12 14v10q0 30 30 32 36 2 36-26V46q0-12-8-12z" fill="#8fc4c6" stroke="#b98a3a" strokeWidth="5" />
      <path d="M48 62 70 40M60 72l32-32M134 66l26-26" stroke="#fff" strokeOpacity=".6" strokeWidth="6" strokeLinecap="round" />
      <path d="M150 84l14-18 8 6" fill="none" stroke="#e8f4f2" strokeWidth="1.5" />
    </svg>
  )
}

function GearPicture({ id }: { id: Gear['id'] }) {
  return id === 'mask_old' ? <MaskDrawing /> : <img src={`./assets/ui/gear/${id}.webp`} alt="" />
}

const GIFT_LINE = 'Ông Tư tặng cây que tre: từ giờ dụ được tôm ra khỏi hang.'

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
    <div className="board">
      <div className="shelf">
        <h2>{gear.name}</h2>
        <p>{describeGear(gear)}</p>
        <div className="shelf-item" key={bought ? 'bought' : 'sale'}>
          <GearPicture id={gear.id} />
          {bought?.hasGift && <img className="gift" src="./assets/ui/gear/tool_lure.webp" alt="Que tre" />}
        </div>
        {!bought && <p className="tag">{formatMoney(gear.price)}</p>}
        {bought && <p className="seal" data-done="true">Đã mua</p>}
      </div>
      {bought?.hasGift && <p className="slip note-slip">{GIFT_LINE}</p>}
      {!bought && missing > 0 && <p className="slip note-slip">Đang có {formatMoney(money)}, còn thiếu {formatMoney(missing)}.</p>}
      <div className="plank-row">
        <button className="wood plank brown" autoFocus={bought !== null || missing > 0} onClick={thenLook(leaveShop)}>Ra bến</button>
        {!bought && missing <= 0 && <button className="wood plank" autoFocus onClick={buy}>Mua</button>}
      </div>
    </div>
  )
}
