import type { StoryGame } from './types.ts'
import { getState } from '../game/store.ts'

/** Con còn thấy được, gần nhất. Không có thì distance là Infinity. */
function nearest({ player, world }: StoryGame, species: string) {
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
  // types.ts chung chưa có tôm hùm bông, chưa có con nào thì distance là Infinity
  const ornate = nearest(game, 'ornate_lobster')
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
    ornate: { distance: ornate.distance, state: ornate.prey?.state ?? null },
    crabDistance: nearest(game, 'king_crab').distance,
    bag,
    shiftLeft,
  }
}

export type Sense = ReturnType<typeof sense>
