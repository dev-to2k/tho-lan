import * as THREE from 'three'
import { noise2 } from './noise'
import type { Site } from './terrain'

/** x, z, bán kính, độ cao; x và z tính trong model của món đồ */
export type Drift = [number, number, number, number]

const RINGS = 5
const SPOKES = 14

/** Đụn cát nhỏ vùi chân đồ vật. Cùng vật liệu với đáy biển, mép chìm xuống dưới mặt cát nên không thấy chỗ nối */
export function createDrifts(site: Site, sand: THREE.Material, places: { matrix: THREE.Matrix4; scale: number; drifts: Drift[] }[]) {
  const positions: number[] = []
  const rock: number[] = []
  const index: number[] = []
  const center = new THREE.Vector3()

  const addDrift = (radius: number, height: number) => {
    const first = rock.length
    for (let ring = 0; ring <= RINGS; ring++) {
      const reach = ring / RINGS
      for (let spoke = 0; spoke < SPOKES; spoke++) {
        const turn = (spoke / SPOKES) * Math.PI * 2
        // mép lượn không tròn đều
        const wide = radius * reach * (0.85 + 0.3 * noise2(center.x + Math.cos(turn) * 1.3, center.z + Math.sin(turn) * 1.3))
        const x = center.x + Math.cos(turn) * wide
        const z = center.z + Math.sin(turn) * wide
        positions.push(x, site.height(x, z) + height * ((1 - reach ** 2) ** 2 - reach * 0.15), z)
        rock.push(THREE.MathUtils.clamp(site.mask(x, z) * 1.15 - 0.18, 0, 1))
        if (ring === RINGS) continue
        const a = first + ring * SPOKES + spoke
        const b = first + ring * SPOKES + ((spoke + 1) % SPOKES)
        index.push(a, b, a + SPOKES, b, b + SPOKES, a + SPOKES)
      }
    }
  }

  for (const { matrix, scale, drifts } of places) {
    for (const [x, z, radius, height] of drifts) {
      center.set(x, 0, z).applyMatrix4(matrix)
      addDrift(radius * scale, height * scale)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aRock', new THREE.Float32BufferAttribute(rock, 1))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, sand)
  mesh.receiveShadow = true
  mesh.renderOrder = 3
  return mesh
}
