import * as THREE from 'three'
import type { Quality } from '../game/types'
import { showCells } from './scatter'
import type { Site } from './terrain'
import { createCliff } from './wall/cliff'
import { createDens } from './wall/dens'
import { createGrowth } from './wall/growth'

export { openYaw } from './wall/dens'
export { createWallSite, WALL_BOUNDS, WALL_LOBSTER_SPOTS, WALL_ORNATE_SPOTS } from './wall/site'

/** Cùng kiểu trả về với createScenery() */
export async function createWallScenery(site: Site, quality: Quality) {
  const [cliff, dens] = await Promise.all([createCliff(site, quality), createDens(site, quality)])
  const parts = [cliff, dens, await createGrowth(site, quality, cliff)]
  const cells = parts.flatMap((part) => part.cells)
  const group = new THREE.Group()
  parts.forEach((part) => part.objects.forEach((object) => group.add(object)))
  cells.forEach(({ near, far }) => {
    group.add(near)
    if (far) group.add(far)
  })
  return { group, cells, obstacles: parts.flatMap((part) => part.obstacles), update: (camera: THREE.Vector3) => showCells(cells, camera) }
}
