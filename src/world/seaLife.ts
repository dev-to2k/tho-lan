import * as THREE from 'three'
import type { Obstacle } from '../engine/player'
import { getState } from '../game/store'
import type { Quality, ZoneId } from '../game/types'
import { loadBottomLife } from './bottomLife'
import { loadOctopus, pickHideouts } from './octopus'
import { showCells, type Cell } from './scatter'
import { tightSpots } from './spawn'
import type { Site } from './terrain'
import { loadTurtle } from './turtle'

const LOAD_BELOW_Y = -0.8

/** Con vật chỉ để ngắm. Chỉ tải khi người chơi đã lặn xuống, để lần tải đầu không nặng thêm */
export function createSeaLife(ground: Site, zone: ZoneId, quality: Quality, rocks: Obstacle[]) {
  const group = new THREE.Group()
  const cells: Cell[] = []
  let turtle: Awaited<ReturnType<typeof loadTurtle>> = null
  let octopus: Awaited<ReturnType<typeof loadOctopus>> = null
  let isRequested = false
  const load = async () => {
    isRequested = true
    turtle = await loadTurtle(zone, quality, rocks)
    if (turtle) group.add(turtle.object)
    // khe hẹp quá nên con bắt được không bao giờ nằm ở đây
    const spots = tightSpots(zone)
    const hideouts = pickHideouts(spots)
    octopus = await loadOctopus(ground, hideouts, quality, rocks)
    if (octopus) group.add(octopus.object)
    const bottom = await loadBottomLife(ground, zone, spots.filter((spot) => !hideouts.includes(spot)))
    bottom.forEach(({ near, far }) => group.add(...[near, far].filter((part) => part !== null)))
    cells.push(...bottom)
  }
  return {
    group,
    update(time: number, dt: number, player: THREE.Vector3) {
      // màn đầu máy quay cũng lướt dưới nước nhưng chưa phải lặn
      if (!isRequested && player.y < LOAD_BELOW_Y && getState().phase !== 'title') void load()
      turtle?.update(time, dt, ground, player)
      octopus?.update(dt, player)
      showCells(cells, player)
    },
  }
}
