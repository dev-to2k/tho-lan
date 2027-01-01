import type { ComponentType } from 'react'
import type { Phase } from '../game/types.ts'
import { useGame } from '../game/store.ts'
import { useCareer } from '../game/career/career.ts'
import { useStoryView } from '../story/view.ts'
import { Dialogue } from './Dialogue.tsx'
import { Hud } from './Hud.tsx'
import { BlackoutScreen, LoadingScreen, MarketScreen, PauseScreen, TitleScreen } from './screens.tsx'
import { ShoreScreen } from './shore/ShoreScreen.tsx'
import './ui.css'

/** Bản đầy đủ có màn bến riêng, demo giữ nguyên màn chợ. */
function Shore() {
  const isCareer = useCareer((state) => state.active)
  return isCareer ? <ShoreScreen /> : <MarketScreen />
}

const SCREENS: Record<Phase, ComponentType> = {
  loading: LoadingScreen,
  title: TitleScreen,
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
  const Screen = SCREENS[phase]
  return (
    <div className="ui">
      {/* cảnh thoại tự dừng game, lúc đó không hiện màn Tạm dừng */}
      {!(inScene && phase === 'paused') && <Screen />}
      <Dialogue />
    </div>
  )
}
