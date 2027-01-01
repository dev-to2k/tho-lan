import type { CareerSpecies, SaleLine } from '../../game/career/types.ts'
import { careerSaleAmount, payDebt, sellCareerBag, useCareer } from '../../game/career/career.ts'
import { quoteBag, SPECIES_IDS, speciesName } from '../../game/career/rules.ts'
import { formatKg, formatMoney } from '../../game/actions.ts'
import { bagWeight } from '../../game/balance.ts'
import economy from '../../game/data/economy.json' with { type: 'json' }
import { useGame } from '../../game/store.ts'
import { CatchPicture } from '../pictures.tsx'
import { useUi } from '../uiState.ts'
import { formatCash, formatShortMoney } from './money.ts'
import { formatNumber, t } from '../../i18n/i18n.ts'

/** Bỏ phần chú trong ngoặc cho vừa một dòng. */
const shortName = (species: CareerSpecies) => t(speciesName(species)).split(' (')[0]

function ReceiptRow({ line }: { line: SaleLine }) {
  const { item, amount, isBulk } = line
  const wound = item.species.endsWith('crab') ? t('gãy càng') : t('gãy râu')
  return (
    <li>
      <CatchPicture species={item.species} />
      <span className="catch">
        <span>{shortName(item.species)}</span>
        {item.damaged && <em>{wound}</em>}
        {isBulk && <em>{t('bán dồn')}</em>}
      </span>
      <span className="weight">{formatNumber(item.weightKg, 2)} kg</span>
      <b>{formatMoney(amount)}</b>
    </li>
  )
}

function EmptyReceipt() {
  const lastSale = useUi((state) => state.lastSale)
  if (lastSale === null) return <p className="receipt-empty">{t('Túi đang trống. Xuống nước kiếm vài con đã.')}</p>
  return (
    <p className="stamp">
      {t('Đã bán')}
      <strong>{formatCash(lastSale)}</strong>
    </p>
  )
}

function FullReceipt() {
  const bag = useGame((state) => state.bag)
  const saleMult = useGame((state) => state.saleMult)
  const career = useCareer((state) => state)
  const { lines } = quoteBag(bag, career)
  const hasBulk = lines.some((line) => line.isBulk)
  return (
    <>
      <div className="receipt-scroll">
        {saleMult < 1 && <p className="receipt-note">{t('Ngất dưới nước: mất nửa tiền hàng.')}</p>}
        <ul>
          {lines.map((line) => (
            <ReceiptRow key={line.item.id} line={line} />
          ))}
        </ul>
        {hasBulk && <p className="receipt-note">{t('Bán dồn: cùng loài bán quá nhiều trong ngày thì bị ép giá.')}</p>}
      </div>
      <button className="sell" onClick={sellCareerBag}>
        {t('Bán hết')} <strong>{formatCash(careerSaleAmount())}</strong>
      </button>
    </>
  )
}

function ShoreReceipt() {
  const bag = useGame((state) => state.bag)
  const isEmpty = bag.length === 0
  return (
    <section className="receipt">
      <header>
        <h2>{t('Phiếu cân')}</h2>
        <span>{isEmpty ? t('Vựa chị Ba Ngân') : t('{count} con, {kg} kg', { count: bag.length, kg: formatKg(bagWeight(bag)) })}</span>
      </header>
      {isEmpty ? <EmptyReceipt /> : <FullReceipt />}
    </section>
  )
}

function priceChange(mult: number) {
  const percent = Math.round((mult - 1) * 100)
  if (percent > 0) return { trend: 'up', text: t('tăng {percent}%', { percent }) }
  if (percent < 0) return { trend: 'down', text: t('giảm {percent}%', { percent: -percent }) }
  return { trend: 'same', text: t('như thường') }
}

function MarketPrices() {
  const market = useCareer((state) => state.market)
  return (
    <section className="board-prices">
      <h3>{t('Giá chợ hôm nay')}</h3>
      <ul className="prices">
        {SPECIES_IDS.map((species) => {
          const { trend, text } = priceChange(market[species] ?? 1)
          return (
            <li key={species}>
              <CatchPicture species={species} />
              <span>{shortName(species)}</span>
              <b data-trend={trend}>{text}</b>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const { minPayment } = economy.debt

/** Các mức trả khác nhau, từ nhỏ tới lớn. Mức cuối là nhiều nhất có thể. */
function paymentChoices(money: number, debt: number) {
  const most = Math.min(money, debt)
  const half = Math.floor(money / 2000) * 1000
  const smaller = [
    { label: t('Trả'), amount: minPayment },
    { label: t('Nửa tiền mặt'), amount: half },
  ].filter(({ amount }) => amount >= minPayment && amount < most)
  const distinct = half === minPayment ? smaller.slice(0, 1) : smaller
  return [...distinct, { label: most === debt ? t('Trả hết nợ') : t('Hết tiền mặt'), amount: most }]
}

function DebtPanel() {
  const money = useGame((state) => state.money)
  const debt = useGame((state) => state.debt)
  if (debt === 0) return null
  const canPay = money >= Math.min(minPayment, debt)
  return (
    <section className="debt">
      <h3>{t('Trả nợ chị Ba Ngân')}</h3>
      {!canPay && <p>{t('Mỗi lần trả ít nhất {money}. Bán hàng rồi quay lại nhé.', { money: formatShortMoney(Math.min(minPayment, debt)) })}</p>}
      {canPay && (
        <div className="payments">
          {paymentChoices(money, debt).map(({ label, amount }) => (
            <button key={label} onClick={() => payDebt(amount)}>
              {label} <b>{formatShortMoney(amount)}</b>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function SellTab() {
  return (
    <div className="stall">
      <ShoreReceipt />
      <div className="stall-side">
        <DebtPanel />
        <MarketPrices />
      </div>
    </div>
  )
}
