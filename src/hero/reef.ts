import * as THREE from 'three'
import type { Quality } from '../game/types'
import { createFish } from '../world/fish'
import { fbm, noise2 } from '../world/noise'
import { createMarineSnow } from '../world/particles'
import { createBackdrop, createSurface } from '../world/surface'
import { createTerrain, type Site } from '../world/terrain'
import { createReefBlocks, lightGrotto } from './block'
import { createCloseUp } from './closeup'
import { createLobster } from './lobster'

export const GROUND = -4

const smooth = THREE.MathUtils.smoothstep

/** Nền cát trước hang, hai bên và phía sau nhô dần thành rạn */
function createHeroSite(): Site {
  const mask = (x: number, z: number) => {
    const beside = smooth(Math.hypot(x * 0.8, z - 2.2), 1.2, 5) * smooth(z, -3, 1.5)
    return THREE.MathUtils.clamp(beside * (0.45 + noise2(x * 0.3, z * 0.3) * 0.5) + 0.12, 0, 1)
  }
  const height = (x: number, z: number) => {
    const away = smooth(Math.hypot(x, z), 1, 5)
    const rise = smooth(z, 1, 9) * 1.1 + mask(x, z) * away * 0.5
    return GROUND + away * (rise + fbm(x * 0.35, z * 0.35, 3) * 0.3) + noise2(x * 1.3, z * 1.3) * 0.012
  }
  const normal = (x: number, z: number, target: THREE.Vector3) =>
    target.set(height(x - 0.3, z) - height(x + 0.3, z), 0.6, height(x, z - 0.3) - height(x, z + 0.3)).normalize()
  return { height, mask, normal }
}

// Đàn cá đặt theo toạ độ vùng rạn của game, dời về quanh hang
const FISH_SHIFT = new THREE.Vector3(-5.4, 0.15, -10.2)

const DEN = { x: 0, z: 0, yaw: Math.PI }

export async function createReefScene(quality: Quality) {
  const site = createHeroSite()
  const [terrain, lobster, fish, reef, sandGrain] = await Promise.all([
    createTerrain(site, quality),
    createLobster(quality),
    createFish({ ...site, height: (x, z) => site.height(x + FISH_SHIFT.x, z + FISH_SHIFT.z) }, 'zone_reef', quality),
    createReefBlocks(site, quality, [DEN]),
    createCloseUp('sand', { repeat: 2.3, strength: 0.75, bump: 0.5 }),
  ])
  sandGrain((terrain.group.children[0] as THREE.Mesh).material as THREE.Material)
  lobster.object.position.set(0.02, GROUND - 0.018, -0.3)
  lobster.object.rotation.y = DEN.yaw - 0.7
  const near = new THREE.Group()
  near.add(terrain.group, reef.group, lobster.object)
  lightGrotto(near)
  fish.group.position.copy(FISH_SHIFT)
  const diver = new THREE.Vector3()
  const surface = createSurface()
  const group = new THREE.Group()
  group.add(createBackdrop(), near, surface, fish.group, createMarineSnow(quality))
  return {
    group,
    update(time: number, dt: number, camera: THREE.Vector3) {
      surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
      terrain.update(camera)
      reef.update(camera)
      lobster.update(dt)
      fish.update(time, dt, diver.subVectors(camera, FISH_SHIFT))
    },
  }
}
