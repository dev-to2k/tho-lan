import type { ReactNode } from 'react'
import type { Offer } from '../../game/career/types.ts'
import { OfferButton } from './OfferButton.tsx'
import { t } from '../../i18n/i18n.ts'

interface Props {
  name: string
  picture: ReactNode
  offer: Offer
  ownedText: string
  verb?: string
  onBuy: () => void
  /** lời dưới tên món */
  children: ReactNode
}

/** Một món đứng trên kệ, thẻ giá treo dưới mép kệ. */
export function ShelfItem({ name, picture, offer, ownedText, verb = t('Mua'), onBuy, children }: Props) {
  return (
    <li>
      <div>
        <h3>{name}</h3>
        {children}
      </div>
      {picture}
      <div className="tag-hook">
        <OfferButton offer={offer} ownedText={ownedText} label={`${verb} ${name}`} verb={verb} onBuy={onBuy} />
      </div>
    </li>
  )
}
