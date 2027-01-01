// Đàn cá: mỗi con tự giữ khoảng cách, bơi cùng hướng, né thợ lặn. Không import three.js.
import type { Point } from './prey.ts'

export interface FlockSpec {
  count: number
  /** Chiều dài thân, mét */
  length: number
  center: [number, number, number]
  /** Vòng lượn của cả đàn quanh center; 0 là đàn ở yên một chỗ như cá thia quanh san hô */
  roam: number
  /** Bán kính đàn tản ra */
  spread: number
  speed: number
  /** 0: con nào con nấy bơi; 1: cả đàn cùng hướng */
  align: number
  /** Thợ lặn vào trong khoảng này thì cá né, mét; cá dạn thì nhỏ */
  shy?: number
}

export interface FlockWorld {
  ground(x: number, z: number): number
  diver: Point
}

/** Cách đáy và mặt nước tối thiểu, mét */
const FLOOR_GAP = 0.45
const SURFACE_GAP = 0.6
const FEAR_RADIUS = 2.5
const BURST = 3.2
const MAX_PITCH = 0.45
/** Hàng xóm mỗi con để mắt tới; xét hết cả đàn thì tốn mà không khác */
const NEIGHBOURS = 7
const GROUND_EVERY = 6

export class Flock {
  spec: FlockSpec
  /** x, y, z từng con */
  position: Float32Array
  velocity: Float32Array
  /** Nhịp đuôi cộng dồn và độ uốn thân khi quay đầu, cho shader */
  beat: Float32Array
  bend: Float32Array
  size: Float32Array
  private fear: Float32Array
  private wander: Float32Array
  /** Độ cao đáy phía trước từng con, hỏi lại vài khung một lần vì hàm địa hình tốn máy */
  private floor: Float32Array
  private step = 0

  constructor(spec: FlockSpec, random: () => number) {
    this.spec = spec
    const { count, center, spread, speed } = spec
    this.position = new Float32Array(count * 3)
    this.velocity = new Float32Array(count * 3)
    this.beat = Float32Array.from({ length: count }, () => random() * 6.28)
    this.bend = new Float32Array(count)
    this.size = Float32Array.from({ length: count }, () => 0.82 + random() * 0.36)
    this.fear = new Float32Array(count)
    this.wander = Float32Array.from({ length: count }, () => random() * 6.28)
    this.floor = new Float32Array(count).fill(-Infinity)
    const target = this.leader(0)
    const heading = random() * 6.28
    for (let i = 0; i < count; i++) {
      const angle = spec.align > 0.5 ? heading : random() * 6.28
      this.position[i * 3] = target.x + (random() + random() - 1) * spread
      this.position[i * 3 + 1] = center[1] + (random() + random() - 1) * spread * 0.45
      this.position[i * 3 + 2] = target.z + (random() + random() - 1) * spread
      this.velocity[i * 3] = Math.sin(angle) * speed
      this.velocity[i * 3 + 2] = Math.cos(angle) * speed
    }
  }

  /** Điểm cả đàn đuổi theo: vòng lượn méo, không lặp rõ */
  private leader(time: number): Point {
    const { center, roam, speed } = this.spec
    if (roam === 0) return { x: center[0], y: center[1], z: center[2] }
    const angle = (time * speed * 0.8) / roam
    const radius = roam * (1 + 0.3 * Math.sin(angle * 2.3 + 1))
    return { x: center[0] + Math.cos(angle) * radius, y: center[1] + Math.sin(angle * 1.7) * 0.6, z: center[2] + Math.sin(angle) * radius }
  }

  update(time: number, dt: number, world: FlockWorld) {
    if (dt <= 0) return
    const delta = Math.min(dt, 0.05)
    const goal = this.leader(time)
    this.step += 1
    for (let i = 0; i < this.spec.count; i++) this.updateFish(i, delta, goal, world)
  }

  private updateFish(i: number, dt: number, goal: Point, world: FlockWorld) {
    const { position: p, velocity: v, spec } = this
    const a = i * 3
    const gap = spec.length * 1.5
    let [pushX, pushY, pushZ, alongX, alongZ] = [0, 0, 0, 0, 0]
    for (let k = 1; k <= NEIGHBOURS; k++) {
      // đổi hàng xóm dần theo khung hình để ai cũng được xét tới
      const b = ((i + k * (1 + ((this.step >> 3) % 5))) % spec.count) * 3
      if (b === a) continue
      const dx = p[a] - p[b]
      const dy = p[a + 1] - p[b + 1]
      const dz = p[a + 2] - p[b + 2]
      const near = Math.hypot(dx, dy, dz) || 1e-3
      if (near < gap) {
        const force = (1 - near / gap) / near
        pushX += dx * force
        pushY += dy * force
        pushZ += dz * force
      }
      alongX += v[b]
      alongZ += v[b + 2]
    }

    const home = { x: goal.x - p[a], y: goal.y - p[a + 1], z: goal.z - p[a + 2] }
    const away = Math.hypot(home.x, home.z) || 1e-3
    // trong vòng tản thì thong thả, ra ngoài mới bị kéo về
    const pull = Math.min(1.5, (away / spec.spread) ** 2 * 0.6) / away
    this.wander[i] += (Math.sin(this.wander[i] * 3.1 + this.step * 0.013 + i) * 0.9 + 0.15) * dt
    const roamX = Math.sin(this.wander[i] + i) * (1 - spec.align * 0.75)
    const roamZ = Math.cos(this.wander[i] + i) * (1 - spec.align * 0.75)

    const scareX = p[a] - world.diver.x
    const scareY = p[a + 1] - world.diver.y
    const scareZ = p[a + 2] - world.diver.z
    const diver = Math.hypot(scareX, scareY, scareZ) || 1e-3
    const danger = Math.max(0, 1 - diver / (spec.shy ?? FEAR_RADIUS))
    // giật mình tức thì, nguôi từ từ
    this.fear[i] = Math.max(danger, this.fear[i] - dt * 0.5)

    const along = Math.hypot(alongX, alongZ) || 1e-3
    let wishX = home.x * pull + roamX * 0.5 + pushX * 1.4 + (alongX / along) * spec.align + (scareX / diver) * danger * 6
    let wishZ = home.z * pull + roamZ * 0.5 + pushZ * 1.4 + (alongZ / along) * spec.align + (scareZ / diver) * danger * 6
    let wishY = home.y * 0.35 + pushY * 0.8 + (scareY / diver) * danger * 1.5 + Math.sin(this.wander[i] * 0.7 + i * 2.4) * 0.12 * spec.spread

    const speed = Math.hypot(v[a], v[a + 2]) || 1e-3
    // nhìn trước một thân rưỡi để ngóc lên trước khi chạm đá
    const look = (0.6 + spec.length) / speed
    if (this.floor[i] === -Infinity || (this.step + i) % GROUND_EVERY === 0) {
      this.floor[i] = Math.max(world.ground(p[a], p[a + 2]), world.ground(p[a] + v[a] * look, p[a + 2] + v[a + 2] * look))
    }
    const floor = this.floor[i] + FLOOR_GAP
    if (p[a + 1] < floor) wishY += (floor - p[a + 1]) * 5
    if (p[a + 1] > -SURFACE_GAP) wishY -= 2

    const wish = Math.hypot(wishX, wishZ) || 1e-3
    wishX /= wish
    wishZ /= wish
    const cruise = spec.speed * (0.75 + 0.25 * Math.sin(this.wander[i] * 2 + i)) * (1 + this.fear[i] * BURST)

    // quay đầu có giới hạn, sợ thì quay gắt
    const before = Math.atan2(v[a], v[a + 2])
    const turn = Math.atan2(Math.sin(Math.atan2(wishX, wishZ) - before), Math.cos(Math.atan2(wishX, wishZ) - before))
    const maxTurn = (1.6 + this.fear[i] * 9) * dt
    const turned = Math.min(maxTurn, Math.max(-maxTurn, turn * Math.min(1, dt * 4)))
    const heading = before + turned
    const now = speed + (cruise - speed) * Math.min(1, dt * (1.2 + this.fear[i] * 8))
    v[a] = Math.sin(heading) * now
    v[a + 2] = Math.cos(heading) * now
    const climb = Math.min(now * MAX_PITCH, Math.max(-now * MAX_PITCH, wishY * 0.5))
    v[a + 1] += (climb - v[a + 1]) * Math.min(1, dt * 2.5)

    p[a] += v[a] * dt
    p[a + 1] = Math.min(Math.max(p[a + 1] + v[a + 1] * dt, this.floor[i] + FLOOR_GAP * 0.5), -SURFACE_GAP * 0.5)
    p[a + 2] += v[a + 2] * dt
    // cá nhỏ quẫy nhanh, bơi nhanh quẫy nhanh
    this.beat[i] += (2.2 + (now / spec.length) * 1.5) * dt * 2
    this.bend[i] += (Math.min(1, Math.max(-1, turned / dt / 3)) - this.bend[i]) * Math.min(1, dt * 6)
  }
}
