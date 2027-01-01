import type { ComponentType } from 'react'
import { useDay, type Panel } from '../../game/day.ts'
import { useStoryView } from '../../story/view.ts'
import { BoatRepair } from './BoatRepair.tsx'
import { JobBoard } from './JobBoard.tsx'
import { ShopShelf } from './ShopShelf.tsx'
import { Night, SleepBook } from './SleepBook.tsx'
import { TravelList } from './TravelList.tsx'
import { Weighing } from './Weighing.tsx'
import './day.css'

const PANELS: Record<Panel, ComponentType> = { job: JobBoard, weigh: Weighing, sleep: SleepBook, shop: ShopShelf, travel: TravelList, repair: BoatRepair }

/** Bảng mở trên bến. Cảnh 3D đứng yên phía sau. */
export function DayPanel() {
  const panel = useDay((state) => state.panel)
  const inScene = useStoryView((state) => state.scene !== null)
  const Content = panel && !inScene ? PANELS[panel] : null
  return (
    <>
      {Content && (
        <main className="day-panel">
          <Content />
        </main>
      )}
      <Night />
    </>
  )
}
