import * as THREE from 'three'
import type { Quality } from '../game/types'
import type { Placement } from './creatures'
import { showCells } from './scatter'
import type { Site } from './terrain'
import { createCliff } from './wall/cliff'
import { FOOT_Z, toGameX, toGameYaw, toGameZ } from './wall/site'
import zone from './wall/zone.json'

export { createWallSite, WALL_BOUNDS } from './wall/site'

// Tầm nhìn vùng này 22 m; xa hơn mức này nước đã che hết nên khỏi vẽ
const VIEW_DISTANCE = 34

/** Hang ở chân vách quay cửa ra khơi, vì quay về thuyền là úp mặt vào đá */
function toPlacement({ x, z, facingDeg }: { x: number; z: number; facingDeg: number }): Placement {
  const spot = { x: toGameX(x), z: toGameZ(z), yaw: toGameYaw(facingDeg) }
  const atFoot = spot.z >= FOOT_Z - 0.5 && spot.z < FOOT_Z + 5
  return atFoot ? { ...spot, yaw: Math.PI - spot.yaw } : spot
}

export const WALL_LOBSTER_SPOTS: Placement[] = zone.spawnPoints.green_lobster.map(toPlacement)
export const WALL_ORNATE_SPOTS: Placement[] = zone.spawnPoints.ornate_lobster.map(toPlacement)

/** Cùng kiểu trả về với createScenery() */
export async function createWallScenery(site: Site, quality: Quality) {
  const parts = await Promise.all([createCliff(site, quality)])
  const cells = parts.flatMap((part) => part.cells)
  const group = new THREE.Group()
  parts.forEach((part) => part.objects.forEach((object) => group.add(object)))
  cells.forEach(({ near, far }) => {
    group.add(near)
    if (far) group.add(far)
  })
  const update = (camera: THREE.Vector3) => {
    showCells(cells, camera)
    cells.forEach(({ center, near, far }) => {
      if (Math.hypot(center.x - camera.x, center.z - camera.z) < VIEW_DISTANCE) return
      near.visible = false
      if (far) far.visible = false
    })
  }
  return { group, obstacles: parts.flatMap((part) => part.obstacles), update }
}
