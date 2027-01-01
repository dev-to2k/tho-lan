import * as THREE from 'three'
import type { Site } from '../terrain'
import { openYaw } from './dens'
import type { WallPart } from './part'
import { WALL_LOBSTER_SPOTS, WALL_ORNATE_SPOTS, landmark } from './site'

// ---------- Dò mặt đá ----------

export interface Surface {
  point: THREE.Vector3
  normal: THREE.Vector3
}

const SEAWARD = 26 // tia dò mặt vách bắn từ đây vào bờ, nên luôn trúng lớp đá ngoài cùng
const SHOREWARD = 4
export const STEP = 0.15

const COLUMN = 0.5 // bề ngang một lát tam giác, mét

/** Tam giác đá bản nhìn gần, xếp theo lát x. Tia dò nào cũng nằm trong vài lát nên khỏi phải xét cả vách */
function rockColumns({ cells }: WallPart) {
  const columns = new Map<number, THREE.Triangle[]>()
  const corners = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
    const { position } = geometry.attributes
    return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix))
  }
  for (const { levels, items } of cells) {
    const { geometry } = levels[0][0]
    const count = geometry.index?.count ?? geometry.attributes.position.count
    for (const { matrix } of items) {
      const points = corners(geometry, matrix)
      const isMirrored = matrix.determinant() < 0
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = [i, i + 1, i + 2].map((k) => points[geometry.index?.getX(k) ?? k])
        const triangle = isMirrored ? new THREE.Triangle(a, c, b) : new THREE.Triangle(a, b, c)
        const last = Math.floor(Math.max(a.x, b.x, c.x) / COLUMN)
        for (let column = Math.floor(Math.min(a.x, b.x, c.x) / COLUMN); column <= last; column++) {
          if (!columns.has(column)) columns.set(column, [])
          columns.get(column)!.push(triangle)
        }
      }
    }
  }
  return columns
}

export function createProbe(site: Site, cliff: WallPart) {
  const columns = rockColumns(cliff)
  const ray = new THREE.Ray()
  const hit = new THREE.Vector3()
  const cast = (origin: THREE.Vector3, direction: THREE.Vector3, far: number): Surface | null => {
    ray.set(origin, direction)
    const ends = [origin.x, origin.x + direction.x * far].map((x) => Math.floor(x / COLUMN))
    let nearest = far
    let found: Surface | null = null
    for (let column = Math.min(...ends); column <= Math.max(...ends); column++) {
      for (const triangle of columns.get(column) ?? []) {
        if (!ray.intersectTriangle(triangle.a, triangle.b, triangle.c, true, hit)) continue
        const distance = hit.distanceTo(origin)
        if (distance >= nearest) continue
        nearest = distance
        found = { point: hit.clone(), normal: triangle.getNormal(new THREE.Vector3()) }
      }
    }
    return found
  }
  const ground = (x: number, z: number): Surface => ({ point: new THREE.Vector3(x, site.height(x, z), z), normal: site.normal(x, z, new THREE.Vector3()) })
  return {
    /** Nhìn từ trên xuống */
    top(x: number, z: number) {
      const rock = cast(new THREE.Vector3(x, -5, z), new THREE.Vector3(0, -1, 0), 25)
      const floor = ground(x, z)
      return rock && rock.point.y > floor.point.y ? rock : floor
    },
    /** Nhìn từ ngoài khơi vào vách */
    front(x: number, y: number) {
      let z = SEAWARD
      while (z > SHOREWARD && site.height(x, z) < y) z -= STEP
      const rock = cast(new THREE.Vector3(x, y, SEAWARD), new THREE.Vector3(0, 0, -1), SEAWARD - SHOREWARD)
      return rock && rock.point.z > z ? rock : ground(x, z)
    },
    isOpen: (from: THREE.Vector3, direction: THREE.Vector3, length: number) => !cast(from, direction, length),
  }
}
export type Probe = ReturnType<typeof createProbe>

// ---------- Chỗ phải chừa ----------

const DEN_RADIUS = 1.45
const MOUTH_REACH = 2.2
const MOUTH_HALF = 0.95
const CRACK = landmark('lm_crack')
const CRACK_HALF = 1.3

export function createClearing(site: Site) {
  const dens = [...WALL_LOBSTER_SPOTS, ...WALL_ORNATE_SPOTS].map((spot) => {
    const yaw = openYaw(site, spot)
    return { at: new THREE.Vector3(spot.x, site.height(spot.x, spot.z) + 0.4, spot.z), sin: Math.sin(yaw), cos: Math.cos(yaw) }
  })
  return (point: THREE.Vector3, radius: number) => {
    const inCrack = Math.abs(point.x - CRACK.x) < CRACK_HALF + radius && point.z > 7 && point.z < 21
    return !inCrack && dens.every(({ at, sin, cos }) => {
      const [dx, dz] = [point.x - at.x, point.z - at.z]
      const ahead = dx * sin + dz * cos
      const aside = Math.abs(dx * cos - dz * sin)
      const blocksMouth = ahead > 0 && ahead < MOUTH_REACH + radius && aside < MOUTH_HALF + radius && Math.abs(point.y - at.y) < 2
      return !blocksMouth && at.distanceTo(point) > DEN_RADIUS + radius
    })
  }
}
