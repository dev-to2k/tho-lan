import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { ZoneId } from '../game/types'
import { seeded } from './noise'
import { renameLevels } from './props'
import { buildCells, groundMatrix, solid, type Detail } from './scatter'
import type { Spot } from './spawn'
import type { Site } from './terrain'

// Con vật nằm yên dưới đáy cho người chơi ngắm: không bắt, không viền trắng.

interface Kind {
  file: string
  count: Record<ZoneId, number>
  /** Phần chìm xuống cát, mét */
  sink: number
  size: [min: number, max: number]
}

const KINDS: Kind[] = [
  { file: 'long_spine_urchin', count: { zone_reef: 15, zone_wall: 3, zone_fjord: 0 }, sink: 0.01, size: [0.7, 1.1] },
  { file: 'blue_starfish', count: { zone_reef: 9, zone_wall: 2, zone_fjord: 0 }, sink: 0.004, size: [0.75, 1.05] },
  { file: 'sea_cucumber', count: { zone_reef: 7, zone_wall: 2, zone_fjord: 0 }, sink: 0.015, size: [0.55, 0.85] },
]

const DETAIL: Detail = { near: 6, middle: 16, reach: 60, shadowReach: 6, lightShadow: true, evenShadow: true }

export async function loadBottomLife(ground: Site, zone: ZoneId, free: Spot[]) {
  const random = seeded(67)
  const spots = [...free].sort(() => random() - 0.5)
  const placed = KINDS.map((kind) => ({
    ...kind,
    matrices: spots.splice(0, kind.count[zone]).map(([x, z]) => {
      const size = THREE.MathUtils.lerp(...kind.size, random())
      return groundMatrix(ground, x, z, size, random() * Math.PI * 2, kind.sink * size, 1)
    }),
  }))
  const cells = await Promise.all(
    placed
      .filter(({ matrices }) => matrices.length > 0)
      .map(async ({ file, matrices }) => {
        const gltf = await loadOptional(`creatures/${file}.glb`)
        if (!gltf) return []
        renameLevels(gltf.scene)
        return buildCells(gltf.scene, file, matrices, solid, undefined, DETAIL)
      }),
  )
  return cells.flat()
}
