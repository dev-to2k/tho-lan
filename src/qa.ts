import type { Game } from './engine/game'
import { getState, setState } from './game/store'

/** Cửa cho phòng kiểm thử, chỉ có khi mở với ?qa=1 */
export function installQa(game: Game) {
  const panel = document.createElement('pre')
  panel.style.cssText = 'position:fixed;right:8px;top:8px;margin:0;padding:6px 8px;background:#000a;color:#fff;font:12px monospace;z-index:99;pointer-events:none'
  document.body.append(panel)
  const qa = {
    game,
    getState: () => {
      const state = getState()
      const { x, y, z } = game.player.position
      return { ...state, cargo: state.bag, player: { x, y, z }, saveVersion: 1 }
    },
    setState,
    stats: () => game.stats(),
    /** Tua luật chơi mà không vẽ, tính bằng giây trong game */
    advance: (seconds: number) => game.advance(seconds),
    /** Vẽ khung va chạm màu xanh lá đè lên vùng đang đứng */
    showSolids: () => void game.world.group.add(game.world.solids.sketch()),
    /** Đặt người chơi cố định để chụp hình */
    place: (x: number, y: number, z: number, yaw: number, pitch: number, freeze = true) => {
      game.freeze = freeze
      game.player.position.set(x, y, z)
      game.player.velocity.set(0, 0, 0)
      game.player.yaw = yaw
      game.player.pitch = pitch
    },
  }
  Object.assign(window, { __qa: qa })
  setInterval(() => {
    const { fps, drawCalls, triangles, textures, resolution } = qa.stats()
    panel.textContent = `${fps} fps\n${drawCalls} draw\n${Math.round(triangles / 1000)}k tam giác\n${textures} texture\n${getState().quality} ${resolution}`
  }, 500)
}
