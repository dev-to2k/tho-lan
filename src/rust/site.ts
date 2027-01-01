// Hình đáy biển tính bằng lõi Rust (rust/src/site.rs), cùng cách gọi với createSite trong src/world/terrain.ts.
import type { Vector3 } from 'three'
import type { ZoneId } from '../game/types'
import { DEN_MOUTHS, type Site } from '../world/terrain'
import { CRACK, FOOT_Z, LIP_Z, PROFILE } from '../world/wall/site'
import type { Core } from './core'

const ZONES: ZoneId[] = ['zone_reef', 'zone_fjord', 'zone_wall']
const NUMBERS: Record<ZoneId, number[]> = {
  zone_reef: DEN_MOUTHS.flat(),
  zone_fjord: [],
  zone_wall: [LIP_Z, FOOT_Z, CRACK.x, ...PROFILE.flat()],
}
const NORMAL_STEP = 0.3

export function createRustSite(core: Core, zone: ZoneId): Site {
  core.setSite(ZONES.indexOf(zone), NUMBERS[zone])
  const height = (x: number, z: number) => core.siteHeight(x, z)
  const normal = (x: number, z: number, target: Vector3) => {
    const e = NORMAL_STEP
    return target.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize()
  }
  return { height, mask: (x, z) => core.siteMask(x, z), normal }
}
