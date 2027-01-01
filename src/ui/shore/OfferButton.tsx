import type { Offer } from '../../game/career/types.ts'
import { formatShortMoney } from './money.ts'
import { t } from '../../i18n/i18n.ts'

interface Props {
  offer: Offer
  ownedText: string
  /** tên đầy đủ của việc mua, cho người dùng trình đọc màn hình */
  label: string
  onBuy: () => void
}

function offerNote(offer: Offer) {
  if (offer.kind === 'poor') return t('Thiếu {money}', { money: formatShortMoney(offer.missing) })
  if (offer.kind === 'locked') return offer.reason
  return t('Mua')
}

/** Nút mua: giá ở trên, lý do chưa mua được ở dưới. */
export function OfferButton({ offer, ownedText, label, onBuy }: Props) {
  if (offer.kind === 'owned') return <span className="offer-owned">{ownedText}</span>
  const price = offer.price > 0 ? formatShortMoney(offer.price) : t('Quà')
  const note = offerNote(offer)
  return (
    <button
      className="offer primary"
      disabled={offer.kind !== 'ready'}
      aria-label={`${label}, ${price}, ${note}`}
      onClick={onBuy}
    >
      {price}
      <small>{note}</small>
    </button>
  )
}
