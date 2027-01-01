// Mặt đi được và va chạm của bến, theo layout.json của đội Blender. Không import three để chạy thử được bằng node.
import layout from './layout.json' with { type: 'json' }

const STEP = 0.7 // bậc cao nhất trèo lên được
const DROP = 1.2 // bậc cao nhất nhảy xuống được: từ cầu xuống bãi
const BODY = 0.32 // bán kính người
const WALL_TOP = 3 // vật cản nào cũng cao hơn đầu người, tính từ mặt đất

const { ground, decks, colliders, walk } = layout

/** Nền đất cát, nội suy giữa bốn mắt lưới. */
function terrainHeight(x: number, z: number) {
  const column = Math.min(ground.nx - 1.001, Math.max(0, (x - ground.x0) / ground.step))
  const row = Math.min(ground.nz - 1.001, Math.max(0, (z - ground.z0) / ground.step))
  const i = Math.floor(column)
  const k = Math.floor(row)
  const at = (di: number, dk: number) => ground.h[(k + dk) * ground.nx + i + di]
  const near = at(0, 0) + (at(1, 0) - at(0, 0)) * (column - i)
  const far = at(0, 1) + (at(1, 1) - at(0, 1)) * (column - i)
  return near + (far - near) * (row - k)
}

/** Nước sâu bao nhiêu mét ở điểm này, trên bờ thì âm */
export const groundDepth = (x: number, z: number) => -terrainHeight(x, z)

/** Độ cao chỗ đứng: sàn cứng được ưu tiên hơn nền đất. */
export function groundHeight(x: number, z: number) {
  const deck = decks.find((area) => x >= area.x[0] && x <= area.x[1] && z >= area.z[0] && z <= area.z[1])
  return deck ? deck.y : terrainHeight(x, z)
}

/** Vật đã dời đi chỗ khác thì chỗ cũ hết chắn đường */
const moved = new Set<string>()
export const openGround = (id: string) => moved.add(id)

/** Có vật đặc ở điểm này không. Dùng cho người (có bán kính) và cho camera (margin nhỏ). */
export function isBlocked(x: number, y: number, z: number, margin = BODY) {
  return colliders.some((box) => {
    if (moved.has(box.id)) return false
    const cos = Math.cos(box.yaw)
    const sin = Math.sin(box.yaw)
    const dx = x - box.x
    const dz = z - box.z
    const isInside = Math.abs(dx * cos - dz * sin) < box.sx / 2 + margin && Math.abs(dx * sin + dz * cos) < box.sz / 2 + margin
    return isInside && y < groundHeight(box.x, box.z) + WALL_TOP
  })
}

/** Lội quá sâu hay ra khỏi bến thì đứng lại. Sàn cứng nhô ra biển thì đi hết được. */
function isOutside(x: number, z: number, height: number) {
  if (x < walk.x[0] || x > walk.x[1] || z < walk.z[0]) return true
  return height < 0 && (z > walk.z[1] || height < walk.maxWade)
}

function canStand(x: number, z: number, fromY: number) {
  const height = groundHeight(x, z)
  return !isOutside(x, z, height) && height - fromY < STEP && fromY - height < DROP && !isBlocked(x, height + 0.5, z)
}

export interface Spot2 {
  x: number
  z: number
}

/** Góc lách khi đụng vật đặt xéo, ví dụ mạn thuyền: nhẹ trước, gắt sau */
const DODGES = [0.5, -0.5, 1, -1, 1.35, -1.35]

/** Bước một đoạn, vướng thì trượt dọc theo vật cản. */
export function step(from: Spot2, dx: number, dz: number): Spot2 {
  const { x, z } = from
  const y = groundHeight(x, z)
  if (canStand(x + dx, z + dz, y)) return { x: x + dx, z: z + dz }
  if (canStand(x + dx, z, y)) return { x: x + dx, z }
  if (canStand(x, z + dz, y)) return { x, z: z + dz }
  for (const angle of DODGES) {
    const part = Math.cos(angle)
    const turned = { x: x + (dx * part - dz * Math.sin(angle)) * part, z: z + (dx * Math.sin(angle) + dz * part) * part }
    if (canStand(turned.x, turned.z, y)) return turned
  }
  return from
}
