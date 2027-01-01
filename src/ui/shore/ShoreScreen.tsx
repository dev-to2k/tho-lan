import type { ComponentType } from 'react'
import type { ShoreTab } from '../uiState.ts'
import { useCareer } from '../../game/career/career.ts'
import { CHAPTERS } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { setUi, useUi } from '../uiState.ts'
import { BusinessTab } from './BusinessTab.tsx'
import { ChapterTab } from './ChapterTab.tsx'
import { GearTab } from './GearTab.tsx'
import { formatCash, formatShortMoney } from './money.ts'
import { SailBar } from './SailBar.tsx'
import { SellTab } from './SellTab.tsx'
import { TreasureTab } from './TreasureTab.tsx'
import './shore.css'
import { t } from '../../i18n/i18n.ts'

const TABS: { id: ShoreTab; label: string; Content: ComponentType }[] = [
  { id: 'sell', label: t('Bán hàng'), Content: SellTab },
  { id: 'gear', label: t('Đồ nghề'), Content: GearTab },
  { id: 'treasures', label: t('Sắm sửa'), Content: TreasureTab },
  { id: 'business', label: t('Làm ăn'), Content: BusinessTab },
  { id: 'chapters', label: t('Chặng đường'), Content: ChapterTab },
]

function ShoreHead() {
  const money = useGame((state) => state.money)
  const debt = useGame((state) => state.debt)
  const day = useGame((state) => state.day)
  const current = useCareer((state) => state.chapter)
  const chapter = CHAPTERS.find(({ id }) => id === current)
  return (
    <header className="shore-head">
      <p className="money" key={money}>
        {formatCash(money)}
      </p>
      {debt > 0 && <p className="shore-debt">{t('Còn nợ {money}', { money: formatShortMoney(debt) })}</p>}
      <p className="shore-day">{t('Ngày {day}', { day })}</p>
      <p className="shore-chapter">{chapter && t(chapter.name)}</p>
    </header>
  )
}

function ShoreTabs({ open }: { open: ShoreTab }) {
  return (
    <div className="shore-tabs" role="tablist" aria-label={t('Việc trên bến')}>
      {TABS.map(({ id, label }) => (
        <button
          key={id}
          id={`shore-tab-${id}`}
          role="tab"
          aria-selected={id === open}
          aria-controls="shore-panel"
          onClick={() => setUi({ shoreTab: id })}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** Màn bến của bản đầy đủ: khung đứng yên, chỉ phần trong thẻ cuộn. */
export function ShoreScreen() {
  const open = useUi((state) => state.shoreTab)
  const Content = TABS.find(({ id }) => id === open)!.Content
  return (
    <main className="screen shore">
      <ShoreHead />
      <ShoreTabs open={open} />
      <section className="shore-panel" id="shore-panel" role="tabpanel" aria-labelledby={`shore-tab-${open}`} key={open}>
        <Content />
      </section>
      <SailBar />
    </main>
  )
}
