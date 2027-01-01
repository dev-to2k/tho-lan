import * as THREE from 'three'
import type { Obstacle } from '../engine/player'
import { getState } from '../game/store'
import type { Quality, ZoneId } from '../game/types'
import { loadBottomLife } from './bottomLife'
import { glidersIn, loadGliders } from './glider'
import { loadLurkers, LURKERS, pickHideouts } from './lurker'
import { loadMorays } from './moray'
import { showCells, type Cell } from './scatter'
import { tightSpots, type Spot } from './spawn'
import type { Site } from './terrain'

const LOAD_BELOW_Y = -0.8

/** Chia khe trống cho từng con nấp; rest là các khe còn lại. Khe hẹp quá nên con bắt được không bao giờ nằm ở đây */
export function shareSpots(zone: ZoneId) {
  let rest = tightSpots(zone)
  const homes = LURKERS.filter(({ zones }) => zones.includes(zone)).map((spec) => {
    const dens: Spot[][] = []
    for (let i = 0; i < spec.count; i++) {
      const den = pickHideouts(rest, spec.hideouts)
      if (den.length === 0) break
      dens.push(den)
      rest = rest.filter((spot) => !den.includes(spot))
    }
    return { spec, dens }
  })
  return { homes, rest }
}

/** Con vật chỉ để ngắm. Chỉ tải khi người chơi đã lặn xuống, để lần tải đầu không nặng thêm */
export function createSeaLife(ground: Site, zone: ZoneId, quality: Quality, rocks: Obstacle[]) {
  const group = new THREE.Group()
  const cells: Cell[] = []
  const gliders: NonNullable<Awaited<ReturnType<typeof loadGliders>>>[] = []
  const lurkers: Awaited<ReturnType<typeof loadLurkers>> = []
  const morays: Awaited<ReturnType<typeof loadMorays>> = []
  let isRequested = false
  const load = async () => {
    isRequested = true
    for (const spec of glidersIn(zone)) {
      const loaded = await loadGliders(spec, quality, rocks)
      if (!loaded) continue
      gliders.push(loaded)
      group.add(...loaded.bodies.map(({ object }) => object))
    }
    const { homes, rest } = shareSpots(zone)
    for (const { spec, dens } of homes) {
      const loaded = await loadLurkers(spec, dens, ground, quality, rocks)
      lurkers.push(...loaded)
      loaded.forEach(({ object }) => group.add(object))
    }
    morays.push(...(await loadMorays(zone, quality)))
    morays.forEach(({ object }) => group.add(object))
    const bottom = await loadBottomLife(ground, zone, rest)
    bottom.forEach(({ near, far }) => group.add(...[near, far].filter((part) => part !== null)))
    cells.push(...bottom)
  }
  return {
    group,
    update(time: number, dt: number, player: THREE.Vector3) {
      // màn đầu máy quay cũng lướt dưới nước nhưng chưa phải lặn
      if (!isRequested && player.y < LOAD_BELOW_Y && getState().phase !== 'title') void load()
      gliders.forEach((glider) => glider.update(time, dt, ground, player))
      lurkers.forEach((lurker) => lurker.update(dt, player))
      morays.forEach((moray) => moray.update(dt, player))
      showCells(cells, player)
    },
  }
}
