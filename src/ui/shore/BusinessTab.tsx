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

function BusinessCard({ business, level }: { business: Business; level: number }) {
  const canGrow = level < business.maxLevel
  return (
    <li className="card">
      <div className="deal">
        <div>
          <h3>{business.name}</h3>
          <p>
            Cấp {level}/{business.maxLevel}
            {level > 0 && <>, lời <b>{formatShortMoney(profitUpTo(business, level))}</b> mỗi ngày</>}
          </p>
          {canGrow && (
            <p className="gain">
              Lên cấp {level + 1}: lời thêm {formatShortMoney(bizProfit(business.id, level + 1))}
            </p>
          )}
        </div>
        <OfferButton
          offer={bizOffer(business.id)}
          ownedText="Đã lớn nhất"
          label={`Mua ${business.name} cấp ${level + 1}`}
          onBuy={() => buyBiz(business.id)}
        />
      </div>
    </li>
  )
}

function CompanySummary() {
  const career = useCareer((state) => state)
  const profit = dailyProfit(career.biz)
  const brand = brandMult(career)
  const repeat = repeatMult(career)
  return (
    <div className="company">
      <dl className="sums">
        <div>
          <dt>Lời mỗi ngày</dt>
          <dd>{formatShortMoney(profit)}</dd>
        </div>
        <div>
          <dt>Thương hiệu</dt>
          <dd>{formatMult(brand)}</dd>
        </div>
        <div>
          <dt>Sáng mai nhận</dt>
          <dd className="gold">{formatShortMoney(profit * brand)}</dd>
        </div>
      </dl>
      <p>Hàng do chính tay bạn lặn được khách giành nhau mua. Hôm nay bán được nhiều, cả công ty lời theo.</p>
      {repeat < 1 && (
        <p>
          {career.pastZones.length + 1} lượt gần đây có {sameZoneDives(career)} lượt ở {ZONE_NAMES[career.diveZone]} nên khách
          ngán, thương hiệu nhân {formatMult(repeat)}. Mai đổi vùng khác đi.
        </p>
      )}
      {career.lastPayout && (
        <p>
          Ngày vừa qua công ty đưa về <b>{formatShortMoney(career.lastPayout.amount)}</b>, thương hiệu{' '}
          {formatMult(career.lastPayout.brand)}.
        </p>
      )}
    </div>
  )
}

export function BusinessTab() {
  const levels = useCareer((state) => state.biz)
  useGame((state) => state.money)
  return (
    <>
      <CompanySummary />
      <ul className="cards">
        {BUSINESSES.map((business) => (
          <BusinessCard key={business.id} business={business} level={levels[business.id]} />
        ))}
      </ul>
    </>
  )
}
