import type { Business } from '../../game/career/types.ts'
import { bizOffer, buyBiz, useCareer } from '../../game/career/career.ts'
import { bizProfit, brandMult, BUSINESSES, dailyProfit, repeatMult, sameZoneDives, ZONE_NAMES } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { formatMult, formatShortMoney } from './money.ts'
import { OfferButton } from './OfferButton.tsx'

/** Lời mỗi ngày cộng dồn của mọi cấp đã mua. */
function profitUpTo(business: Business, level: number) {
  const levels = Array.from({ length: level }, (_, index) => bizProfit(business.id, index + 1))
  return levels.reduce((sum, profit) => sum + profit, 0)
}

function BusinessRow({ business, level }: { business: Business; level: number }) {
  return (
    <li>
      <div className="biz-name">
        <h3>{business.name}</h3>
        <p>
          Cấp {level}/{business.maxLevel}
        </p>
      </div>
      <div className="biz-profit">
        {level > 0 && (
          <p>
            <b>{formatShortMoney(profitUpTo(business, level))}</b> mỗi ngày
          </p>
        )}
        {level < business.maxLevel && (
          <p>
            Cấp {level + 1} thêm <span>{formatShortMoney(bizProfit(business.id, level + 1))}</span>
          </p>
        )}
      </div>
      <OfferButton
        offer={bizOffer(business.id)}
        ownedText="Đã lớn nhất"
        label={`Mua ${business.name} cấp ${level + 1}`}
        verb={level > 0 ? 'Nâng cấp' : 'Mua'}
        onBuy={() => buyBiz(business.id)}
      />
    </li>
  )
}

function CompanyLedger() {
  const career = useCareer((state) => state)
  const profit = dailyProfit(career.biz)
  const brand = brandMult(career)
  const repeat = repeatMult(career)
  return (
    <section className="ledger">
      <h2>Sổ làm ăn</h2>
      <p className="ledger-big">
        Sáng mai nhận
        <strong>{formatShortMoney(profit * brand)}</strong>
      </p>
      <dl>
        <div>
          <dt>Lời mỗi ngày</dt>
          <dd>{formatShortMoney(profit)}</dd>
        </div>
        <div>
          <dt>Thương hiệu</dt>
          <dd>{formatMult(brand)}</dd>
        </div>
        {career.lastPayout && (
          <div>
            <dt>Ngày vừa qua</dt>
            <dd>{formatShortMoney(career.lastPayout.amount)}</dd>
          </div>
        )}
      </dl>
      {repeat < 1 && (
        <p className="ledger-warn">
          {career.pastZones.length + 1} lượt gần đây có {sameZoneDives(career)} lượt ở {ZONE_NAMES[career.diveZone]} nên khách
          ngán, thương hiệu nhân {formatMult(repeat)}. Mai đổi vùng khác đi.
        </p>
      )}
      <p className="ledger-tip">Hàng do chính tay bạn lặn được khách giành nhau mua. Hôm nay bán được nhiều, cả công ty lời theo.</p>
    </section>
  )
}

export function BusinessTab() {
  const levels = useCareer((state) => state.biz)
  useGame((state) => state.money)
  return (
    <div className="stall books">
      <CompanyLedger />
      <ul className="stall-side businesses">
        {BUSINESSES.map((business) => (
          <BusinessRow key={business.id} business={business} level={levels[business.id]} />
        ))}
      </ul>
    </div>
  )
}
