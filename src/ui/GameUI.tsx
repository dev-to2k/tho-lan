import type { ComponentType } from 'react'
import type { Phase } from '../game/types.ts'
import { useGame } from '../game/store.ts'
import { Hud } from './Hud.tsx'
import { BlackoutScreen, LoadingScreen, MarketScreen, PauseScreen, TitleScreen } from './screens.tsx'
import './ui.css'

const SCREENS: Record<Phase, ComponentType> = {
  loading: LoadingScreen,
  title: TitleScreen,
  surface: Hud,
  diving: Hud,
  market: MarketScreen,
  paused: PauseScreen,
  blackout: BlackoutScreen,
}

/** Lớp phủ trên canvas 3D. Canvas nằm dưới, ui chỉ bắt chuột ở nút và màn hình đầy. */
export function GameUI() {
  const Screen = SCREENS[useGame((state) => state.phase)]
  return (
    <div className="ui">
      <Screen />
    </div>
  )
}
