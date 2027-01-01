import type { SpeciesId } from '../game/types.ts'
import type { StoryGame } from './types.ts'
import { getState } from '../game/store.ts'

/** Con còn thấy được, gần nhất. Không có thì distance là Infinity. */
function nearest({ player, world }: StoryGame, species: SpeciesId) {
  const { x, y, z } = player.position
  return world.creatures
    .filter((creature) => creature.species === species && creature.visible)
    .map(({ prey }) => ({
      prey,
      distance: Math.hypot(prey.position.x - x, prey.position.y - y, prey.position.z - z),
    }))
    .reduce((best, next) => (next.distance < best.distance ? next : best), { prey: null, distance: Infinity } as Near)
}

interface Near {
  prey: StoryGame['world']['creatures'][number]['prey'] | null
  distance: number
}

/** Ảnh chụp những gì cốt truyện cần biết ngay lúc này, chỉ đọc. */
export function sense(game: StoryGame) {
  const { zone, phase, oxygen, oxygenMax, bag, shiftLeft } = getState()
  const { position, yaw, pitch, atSurface } = game.player
  const lobster = nearest(game, 'green_lobster')
  return {
    zone,
    phase,
    yaw,
    pitch,
    x: position.x,
    y: position.y,
    z: position.z,
    depth: Math.max(0, -position.y),
    atSurface,
    /** 0..1 */
    air: oxygen / oxygenMax,
    shellDistance: nearest(game, 'top_shell').distance,
    lobster: {
      distance: lobster.distance,
      state: lobster.prey?.state ?? null,
      pokes: lobster.prey?.pokes ?? 0,
    },
    bag,
    shiftLeft,
  }
}

export type Sense = ReturnType<typeof sense>
