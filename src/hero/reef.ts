import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Quality } from '../game/types'
import { createFish } from '../world/fish'
import { fbm, noise2 } from '../world/noise'
import { createMarineSnow } from '../world/particles'
import { showCells, solid } from '../world/scatter'
import { createBackdrop, createSurface } from '../world/surface'
import { createTerrain, type Site } from '../world/terrain'
import { createCloseUp } from './closeup'
import { createDressing } from './dressing'
import { inGrotto, setGrotto } from './grotto'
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

const DEN = { x: 0, z: 0, yaw: Math.PI }

async function createDen() {
  const rocks = await loadOptional('env/rocks.glb')
  const node = rocks!.scene.getObjectByName('den_0') as THREE.Mesh
  const mesh = new THREE.Mesh(node.geometry, solid(node.material as THREE.MeshStandardMaterial))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.position.set(DEN.x, GROUND - 0.03, DEN.z)
  mesh.rotation.y = DEN.yaw
  return mesh
}

export async function createReefScene(quality: Quality) {
  const site = createHeroSite()
  setGrotto({ position: new THREE.Vector3(DEN.x, GROUND, DEN.z), yaw: DEN.yaw, size: new THREE.Vector3(0.95, 0.5, 0.95) })
  const [terrain, den, lobster, fish, cells, sandGrain, rockGrain] = await Promise.all([
    createTerrain(site, quality),
    createDen(),
    createLobster(),
    createFish(site),
    createDressing(site, quality),
    createCloseUp('sand', { repeat: 2.3, strength: 0.75, bump: 0.5 }),
    createCloseUp('reefrock', { repeat: 2.6, strength: 0.85, bump: 0.9 }),
  ])
  sandGrain((terrain.children[0] as THREE.Mesh).material as THREE.Material)
  rockGrain(den.material)
  const near = new THREE.Group()
  near.add(terrain, den, lobster.object)
  lobster.object.position.set(0.02, GROUND + 0.005, -0.02)
  lobster.object.rotation.y = DEN.yaw - 0.28
  cells.forEach((cell) => {
    near.add(cell.near)
    if (cell.far) near.add(cell.far)
  })
  near.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.isMesh) inGrotto(mesh.material as THREE.Material)
  })
  const surface = createSurface()
  const group = new THREE.Group()
  group.add(createBackdrop(), near, surface, fish.group, createMarineSnow(quality))
  return {
    group,
    update(time: number, dt: number, camera: THREE.Vector3) {
      surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
      showCells(cells, camera)
      lobster.update(dt)
      fish.update(time, dt, camera)
    },
  }
}
