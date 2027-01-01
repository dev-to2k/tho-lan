import type { ComponentType } from 'react'
import type { Phase } from '../game/types.ts'
import { useDay } from '../game/day.ts'
import { useGame } from '../game/store.ts'
import { useCareer } from '../game/career/career.ts'
import { useStoryView } from '../story/view.ts'
import { Dialogue } from './Dialogue.tsx'
import { Hud } from './Hud.tsx'
import { BlackoutScreen, LoadingScreen, MarketScreen, PauseScreen, TitleScreen } from './screens.tsx'
import { ShoreScreen } from './shore/ShoreScreen.tsx'
import { DayPanel } from './day/DayPanel.tsx'
import { NoMask } from './day/NoMask.tsx'
import { ShoreHud } from './day/ShoreHud.tsx'
import { TitleCard } from './day/TitleCard.tsx'
import { VoyageScreen } from './day/VoyageScreen.tsx'
import './ui.css'

/** Bản đầy đủ có màn bến riêng, demo giữ nguyên màn chợ. */
function Shore() {
  const isCareer = useCareer((state) => state.active)
  return isCareer ? <ShoreScreen /> : <MarketScreen />
}

const SCREENS: Record<Phase, ComponentType> = {
  loading: LoadingScreen,
  title: TitleScreen,
  shore: ShoreHud,
  voyage: VoyageScreen,
  surface: Hud,
  diving: Hud,
  market: Shore,
  paused: PauseScreen,
  blackout: BlackoutScreen,
}

/** Lớp phủ trên canvas 3D. Canvas nằm dưới, ui chỉ bắt chuột ở nút và màn hình đầy. */
export function GameUI() {
  const phase = useGame((state) => state.phase)
  const inScene = useStoryView((state) => state.scene !== null)
  const hasPanel = useDay((state) => state.panel !== null)
  const Screen = SCREENS[phase]
  return (
    <div className="ui">
      <NoMask />
      {/* cảnh thoại tự dừng game, lúc đó không hiện màn Tạm dừng */}
      {!((inScene || hasPanel) && phase === 'paused') && <Screen />}
      <TitleCard />
      <DayPanel />
      <Dialogue />
    </div>
  )
}
