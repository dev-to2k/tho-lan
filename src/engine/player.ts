import * as THREE from 'three'
import type { InputState } from '../game/types'
import type { BodyPhysics } from '../rust/physics'
import type { Solids } from './solids'

const LOOK_SPEED = 0.0022
const SURFACE_Y = 0.17 // mắt khi nổi
const BODY_CLEARANCE = 0.45
/** Ra quá mép từng này mét thì lực đẩy gần bằng sức bơi */
const EDGE_FEEL = 0.9
/** Mắt gần mặt đá hơn mức này là đang bị ép vào khe */
const SQUEEZE_GAP = 0.15
/** Mắt dừng cách mặt đá ngần này, đủ để ống kính không cắt vào đá */
const EYE_GAP = 0.3

export interface SwimStats {
  swimSpeed: number
  sprintMult: number
  sneakSpeed: number
}

export interface Obstacle {
  center: THREE.Vector3
  radius: number
}

/** Thân người chơi: vị trí, vận tốc, hướng nhìn. Camera chỉ đọc từ đây nên sau này thêm góc thứ ba không phải sửa. */
export class Player {
  position = new THREE.Vector3(0.8, SURFACE_Y, 2.2)
  velocity = new THREE.Vector3()
  yaw = Math.PI
  pitch = -0.25
  /** Vật lý viết bằng Rust; null thì dùng cách tính đơn giản ở cuối move() */
  body: BodyPhysics | null = null
  /** chỗ gần nhất không bị ép vào đá */
  private lastFree = new THREE.Vector3()
  private wish = new THREE.Vector3()
  private forward = new THREE.Vector3()
  private right = new THREE.Vector3()

  get speed() {
    return this.velocity.length()
  }

  get atSurface() {
    return this.position.y > -0.12
  }

  look(input: InputState) {
    this.yaw -= input.lookDX * LOOK_SPEED
    this.pitch = THREE.MathUtils.clamp(this.pitch - input.lookDY * LOOK_SPEED, -1.45, 1.45)
    input.lookDX = 0
    input.lookDY = 0
  }

  private topSpeed(input: InputState, stats: SwimStats) {
    if (input.sneak) return stats.sneakSpeed
    return input.sprint ? stats.swimSpeed * stats.sprintMult : stats.swimSpeed
  }

  move(input: InputState, stats: SwimStats, dt: number) {
    const cosPitch = Math.cos(this.pitch)
    this.forward.set(-Math.sin(this.yaw) * cosPitch, Math.sin(this.pitch), -Math.cos(this.yaw) * cosPitch)
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
    this.wish
      .set(0, 0, 0)
      .addScaledVector(this.forward, input.moveY)
      .addScaledVector(this.right, input.moveX)
    this.wish.y += input.vertical
    if (this.wish.lengthSq() > 1) this.wish.normalize()
    this.wish.multiplyScalar(this.topSpeed(input, stats))
    if (this.body) {
      this.body.swim(this.position, this.velocity, this.wish, Math.max(this.topSpeed(input, stats), stats.swimSpeed), dt)
      return
    }
    // nước cản: tăng tốc vừa, trôi thêm một đoạn khi thả phím
    const response = this.wish.lengthSq() > 0.001 ? 2.6 : 1.5
    this.velocity.lerp(this.wish, 1 - Math.exp(-response * dt))
    this.position.addScaledVector(this.velocity, dt)
  }

  /** zone rộng width x length, thuyền ở giữa cạnh nông */
  /** Dòng chảy đẩy lại ở mép vùng lặn. Trả về true khi lực đẩy đủ mạnh để người chơi thấy bị giữ lại. */
  keepInside(halfWidth: number, length: number, dt: number) {
    const p = this.position
    const push = (over: number) => Math.min(over, 5) * 0.9 * dt
    if (p.x > halfWidth - 5) p.x -= push(p.x - halfWidth + 5)
    if (p.x < -halfWidth + 5) p.x += push(-halfWidth + 5 - p.x)
    if (p.z > length - 5) p.z -= push(p.z - length + 5)
    const over = Math.max(Math.abs(p.x) - halfWidth + 5, p.z - length + 5, -7 - p.z)
    if (p.z < -7) p.z += push(-7 - p.z)
    return over > EDGE_FEEL
  }

  collide(groundHeight: (x: number, z: number) => number, solids: Solids, waterTop: number) {
    const p = this.position
    solids.push(p, EYE_GAP, this.velocity)
    const floor = groundHeight(p.x, p.z) + BODY_CLEARANCE
    if (p.y < floor) {
      p.y = floor
      this.velocity.y = Math.max(0, this.velocity.y)
    }
    if (p.y > waterTop + SURFACE_Y) {
      p.y = waterTop + SURFACE_Y
      this.velocity.y = Math.min(0, this.velocity.y)
    }
    this.avoidSqueeze(solids)
  }

  /** Khe thấp hơn người: đáy đẩy lên, đá đẩy xuống. Đứng lại ở chỗ vừa rồi chứ không lọt qua đá. */
  private avoidSqueeze(solids: Solids) {
    const isSqueezed = solids.clearance(this.position, SQUEEZE_GAP) < SQUEEZE_GAP
    if (isSqueezed && this.position.distanceTo(this.lastFree) < 0.5) this.position.copy(this.lastFree)
    else this.lastFree.copy(this.position)
  }

  /** Ở sát mặt nước mà không chủ động lặn thì phổi đầy hơi tự đẩy lên */
  float(waterTop: number, dt: number) {
    if (this.position.y < waterTop - 0.45 || this.wish.y < -0.25) return
    this.position.y += (waterTop + SURFACE_Y - this.position.y) * Math.min(1, dt * 5)
  }

  applyTo(camera: THREE.PerspectiveCamera) {
    camera.position.copy(this.position)
    camera.rotation.set(this.pitch, this.yaw, -this.velocity.dot(this.right) * 0.035, 'YXZ')
  }
}
