// Mặt đi được và va chạm của bến. Không import three để chạy thử được bằng node.
import layout from './layout.json' with { type: 'json' }

const STEP = 0.45 // bậc cao nhất bước lên được
const BODY = 0.32 // bán kính người

const SOLIDS = layout.blocks.filter((block) => block.walls)

interface Area {
  x: number[]
  z: number[]
  y: number[]
}

const isInside = (area: Area, x: number, z: number) => x >= area.x[0] && x <= area.x[1] && z >= area.z[0] && z <= area.z[1]

function heightIn({ z: [near, far], y: [from, to] }: Area, z: number) {
  return from + ((to - from) * (z - near)) / (far - near)
}

/** Chỗ đứng cao nhất tại đây, null khi ngoài bến. */
export function groundHeight(x: number, z: number): number | null {
  const heights = layout.areas.filter((area) => isInside(area, x, z)).map((area) => heightIn(area, z))
  return heights.length > 0 ? Math.max(...heights) : null
}

/** Có vật đặc ở điểm này không. Dùng cho người (có bán kính) và cho camera (margin nhỏ). */
export function isBlocked(x: number, y: number, z: number, margin = BODY) {
  return SOLIDS.some(({ center, size }) => {
    const isBeside = Math.abs(x - center[0]) < size[0] / 2 + margin && Math.abs(z - center[2]) < size[2] / 2 + margin
    return isBeside && y > center[1] - 0.1 && y < center[1] + size[1]
  })
}

function canStand(x: number, z: number, fromY: number) {
  const height = groundHeight(x, z)
  return height !== null && Math.abs(height - fromY) < STEP && !isBlocked(x, height + 0.5, z)
}

export interface Spot2 {
  x: number
  z: number
}

/** Bước một đoạn, vướng thì trượt dọc theo vật cản. */
export function step(from: Spot2, dx: number, dz: number): Spot2 {
  const { x, z } = from
  const y = groundHeight(x, z) ?? 0
  if (canStand(x + dx, z + dz, y)) return { x: x + dx, z: z + dz }
  if (canStand(x + dx, z, y)) return { x: x + dx, z }
  if (canStand(x, z + dz, y)) return { x, z: z + dz }
  return from
}
