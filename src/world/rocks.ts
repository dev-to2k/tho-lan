// Đàn cá lượn vòng qua đá. Cách tính của đội dòng chảy (studio/engine-flow/src/school.js). Không import three.js.
import type { Flock } from './flock.ts'
import type { Point } from './prey.ts'

export interface Rock {
  center: Point
  radius: number
}

/** Quay gắt nhất khi tránh đá, radian mỗi giây */
const MAX_TURN = 6
/** Chừa khoảng hở giữa thân cá và mặt đá, mét */
const MARGIN = 0.25

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))

/** Góc cần quay để vừa lướt qua mép tảng đá gần nhất phía trước, 0 là đường trống */
function steer({ position: p, velocity: v, spec }: Flock, i: number, rocks: Rock[]) {
  const a = i * 3
  const speed = Math.hypot(v[a], v[a + 2]) || 1e-4
  const look = 0.5 + speed * 1.3
  let urgent = 0
  let angle = 0
  for (const { center, radius } of rocks) {
    const dx = center.x - p[a]
    const dz = center.z - p[a + 2]
    const reach = radius + spec.length * 0.5 + MARGIN
    // lát cắt của tảng đá ở đúng độ sâu con cá
    const slice = reach * reach - (center.y - p[a + 1]) ** 2
    const away = Math.hypot(dx, dz)
    if (slice <= 0 || away > Math.sqrt(slice) + look) continue
    const ring = Math.sqrt(slice)
    const ahead = (dx * v[a] + dz * v[a + 2]) / speed
    const side = (dx * v[a + 2] - dz * v[a]) / speed
    const edge = away > ring ? Math.asin(ring / away) : Math.PI / 2 + 0.3
    const need = edge - Math.atan2(Math.abs(side), ahead)
    const near = 1 - Math.max(0, away - ring) / look
    if (need <= 0 || near <= urgent) continue
    urgent = near
    angle = side > 0 ? -need : need
  }
  return { urgent, angle }
}

/** Bị dồn vào trong đá thì đặt lại ở mặt đá */
function pushOut({ position: p, spec }: Flock, i: number, rocks: Rock[]) {
  const a = i * 3
  for (const { center, radius } of rocks) {
    const dx = p[a] - center.x
    const dy = p[a + 1] - center.y
    const dz = p[a + 2] - center.z
    const reach = radius + spec.length * 0.5
    const inside = Math.hypot(dx, dy, dz)
    if (inside >= reach || inside === 0) continue
    const out = reach / inside
    p[a] = center.x + dx * out
    p[a + 1] = center.y + dy * out
    p[a + 2] = center.z + dz * out
  }
}

/** Gọi ngay sau flock.update() */
export function avoidRocks(flock: Flock, rocks: Rock[], dt: number) {
  if (dt <= 0 || rocks.length === 0) return
  const step = Math.min(dt, 0.05)
  const { velocity: v, bend } = flock
  for (let i = 0; i < flock.spec.count; i++) {
    const { urgent, angle } = steer(flock, i, rocks)
    if (urgent > 0) {
      const a = i * 3
      const turn = clamp(angle, MAX_TURN * (0.25 + 0.75 * urgent) * step)
      const [x, z] = [v[a], v[a + 2]]
      v[a] = x * Math.cos(turn) + z * Math.sin(turn)
      v[a + 2] = z * Math.cos(turn) - x * Math.sin(turn)
      bend[i] += clamp(turn / step / 3, 1) * Math.min(1, step * 6)
    }
    pushOut(flock, i, rocks)
  }
}

/** Những tảng đá đàn này có thể bơi tới */
export function rocksNear<T extends Rock>({ center, roam, spread }: Flock['spec'], rocks: T[]) {
  const reach = roam * 1.3 + spread * 2 + 2
  return rocks.filter((rock) => Math.hypot(rock.center.x - center[0], rock.center.z - center[2]) < reach + rock.radius)
}
