// Tìm đường đi bộ giữa hai chỗ trên bến, tránh tường và bậc cao. Không import three.
import { groundHeight, isBlocked } from './ground.ts'

const CELL = 0.5
const X0 = -26
const Z0 = -17
const COLUMNS = 106
const ROWS = 88
const MARGIN = 0.32
const STEP = 0.4
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** độ cao từng ô, NaN là không đứng được. Ô nào cần mới tính. */
const heights = new Map<number, number>()

const toPoint = (cell: number) => [X0 + (cell % COLUMNS) * CELL, Z0 + Math.floor(cell / COLUMNS) * CELL]

function toCell(x: number, z: number) {
  const column = Math.round((x - X0) / CELL)
  const row = Math.round((z - Z0) / CELL)
  return column < 0 || row < 0 || column >= COLUMNS || row >= ROWS ? -1 : row * COLUMNS + column
}

function heightOf(cell: number) {
  if (cell < 0) return NaN
  const known = heights.get(cell)
  if (known !== undefined) return known
  const [x, z] = toPoint(cell)
  const y = groundHeight(x, z)
  const height = y < -0.35 || isBlocked(x, y + 0.5, z, MARGIN) ? NaN : y
  heights.set(cell, height)
  return height
}

const canPass = (from: number, to: number) => Math.abs(heightOf(to) - heightOf(from)) < STEP

function nearestFree([x, z]: number[]) {
  for (let ring = 0; ring <= 1.5; ring += CELL) {
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6
      const cell = toCell(x + Math.cos(angle) * ring, z + Math.sin(angle) * ring)
      if (!Number.isNaN(heightOf(cell))) return cell
    }
  }
  return -1
}

/** Đi thẳng từ ô này sang ô kia có vướng gì không */
function isClear(from: number, to: number) {
  const [x0, z0] = toPoint(from)
  const [x1, z1] = toPoint(to)
  const count = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.2)
  let last = from
  for (let i = 1; i <= count; i++) {
    const cell = toCell(x0 + ((x1 - x0) * i) / count, z0 + ((z1 - z0) * i) / count)
    if (!canPass(last, cell)) return false
    last = cell
  }
  return true
}

/** Các điểm rẽ từ from tới to, không kể hai đầu. Không có đường thì trả về null. */
export function findPath(from: number[], to: number[]) {
  const start = nearestFree(from)
  const goal = nearestFree(to)
  if (start < 0 || goal < 0) return null
  // loang từ đích về để lần theo cameFrom là ra đúng chiều đi
  const cameFrom = new Map([[goal, goal]])
  const queue = [goal]
  for (const cell of queue) {
    if (cell === start) break
    const [x, z] = toPoint(cell)
    for (const [dx, dz] of SIDES) {
      const next = toCell(x + dx * CELL, z + dz * CELL)
      if (cameFrom.has(next) || !canPass(cell, next)) continue
      cameFrom.set(next, cell)
      queue.push(next)
    }
  }
  if (!cameFrom.has(start)) return null
  const cells = [start]
  while (cells[cells.length - 1] !== goal) cells.push(cameFrom.get(cells[cells.length - 1])!)
  // bỏ các ô thừa: từ mỗi điểm đi thẳng tới ô xa nhất còn thông
  const turns = [0]
  while (turns[turns.length - 1] < cells.length - 1) {
    const here = turns[turns.length - 1]
    let next = cells.length - 1
    while (next > here + 1 && !isClear(cells[here], cells[next])) next -= 1
    turns.push(next)
  }
  return turns.map((index) => toPoint(cells[index]))
}
