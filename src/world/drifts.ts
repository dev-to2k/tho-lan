import * as THREE from 'three'
import { noise2 } from './noise'
import type { Site } from './terrain'

/** x, z, bán kính, độ cao; x và z tính trong model của món đồ */
export type Drift = [number, number, number, number]

const RINGS = 5
const SPOKES = 14

/** Đụn cát nhỏ vùi chân đồ vật. Vẽ chung với đáy biển, mép chìm xuống dưới mặt cát nên không thấy chỗ nối */
export function createDrifts(site: Site, places: { matrix: THREE.Matrix4; scale: number; drifts: Drift[] }[]) {
  const center = new THREE.Vector3()

  const createDrift = (radius: number, height: number) => {
    const positions: number[] = []
    const rock: number[] = []
    const index: number[] = []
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
        const a = ring * SPOKES + spoke
        const b = ring * SPOKES + ((spoke + 1) % SPOKES)
        index.push(a, b, a + SPOKES, b, b + SPOKES, a + SPOKES)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('aRock', new THREE.Float32BufferAttribute(rock, 1))
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    return geometry
  }

  return places.flatMap(({ matrix, scale, drifts }) =>
    drifts.map(([x, z, radius, height]) => {
      center.set(x, 0, z).applyMatrix4(matrix)
      return createDrift(radius * scale, height * scale)
    }),
  )
}
