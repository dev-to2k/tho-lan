import type { Quality } from '../game/types'
import { CHUNKS, SEGMENTS, WORLD_SIZE, type Site } from './terrain'

/**
 * Mặt đáy đúng như lưới đang vẽ. Lưới thưa nên lệch công thức gốc tới 17 cm ở mức thấp,
 * con vật đứng theo công thức gốc sẽ chìm vào cát hoặc lơ lửng.
 */
export function createGround(site: Site, quality: Quality): Site {
  const step = WORLD_SIZE / CHUNKS / SEGMENTS[quality]

  /** Ô lưới chia đôi theo đường chéo như PlaneGeometry: trả về độ cao và độ dốc theo x, z */
  const sample = (x: number, z: number) => {
    const gridX = (x + WORLD_SIZE / 2) / step
    const gridZ = (z + WORLD_SIZE / 2) / step
    const left = Math.floor(gridX)
    const top = Math.floor(gridZ)
    const u = gridX - left
    const v = gridZ - top
    const corner = (i: number, k: number) => site.height((left + i) * step - WORLD_SIZE / 2, (top + k) * step - WORLD_SIZE / 2)
    const a = corner(1, 0)
    const b = corner(0, 1)
    if (u + v <= 1) {
      const near = corner(0, 0)
      return { height: near + (a - near) * u + (b - near) * v, slopeX: (a - near) / step, slopeZ: (b - near) / step }
    }
    const far = corner(1, 1)
    return { height: far + (b - far) * (1 - u) + (a - far) * (1 - v), slopeX: (far - b) / step, slopeZ: (far - a) / step }
  }

  return {
    mask: site.mask,
    height: (x, z) => sample(x, z).height,
    normal: (x, z, target) => {
      const { slopeX, slopeZ } = sample(x, z)
      return target.set(-slopeX, 1, -slopeZ).normalize()
    },
  }
}
