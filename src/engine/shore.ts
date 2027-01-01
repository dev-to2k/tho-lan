import * as THREE from 'three'
import { getDay, nextStep, setNear, todayPlan, type SpotId } from '../game/day'
import { interact, spotLabel } from '../game/dayActions'
import { getState, setState } from '../game/store'
import type { Quality } from '../game/types'
import { input } from '../input/input'
import { createBlockout } from '../world/shore/blockout'
import { groundHeight, isBlocked, step } from '../world/shore/ground'
import layout from '../world/shore/layout.json'
import { Walker } from '../world/shore/walker'
import { waterUniforms } from './water'

const LOOK_SPEED = 0.0022
const WALK = 2.3
const RUN = 4.6
const WADE = 0.45 // lội nước chậm còn chừng này
const EYE = 1.6
const BACK = 3.3
const SIDE = 0.45
const REACH = 1.9
const SPOTS = Object.entries(layout.spots) as [SpotId, [number, number]][]

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** Bến Gành Rạn đi lại được: người, camera, chỗ bấm. Không giữ luật chơi. */
export class Shore {
  group = new THREE.Group()
  position = new THREE.Vector3()
  yaw = 0
  pitch = -0.12
  private heading = 0
  private speed = 0
  private back = BACK
  private wasUsing = true
  private walker = new Walker()
  private scene = createBlockout()
  private marker = createMarker()

  static async create(quality: Quality) {
    const shore = new Shore()
    await shore.walker.load()
    shore.group.add(shore.scene.group, shore.walker.root, shore.marker)
    shore.group.traverse((node) => {
      if (quality === 'low') node.castShadow = false
    })
    shore.enter()
    return shore
  }

  /** Sáng thì ở nhà. Chiều thì ở chỗ vừa lên bờ. */
  enter() {
    const { morning, landing, beach } = layout.spawn
    if (getDay().part === 'morning') this.standAt(morning)
    else this.standAt(todayPlan().go === 'wade' ? beach : landing)
  }

  standAt({ at: [x, z], yaw }: { at: number[]; yaw: number }) {
    this.position.set(x, groundHeight(x, z) ?? 1.2, z)
    this.yaw = this.heading = yaw
    this.pitch = -0.12
    this.wasUsing = true
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    this.look()
    this.walk(dt)
    this.placeCamera(dt, camera)
    this.updateSpot()
    this.animate(dt, camera)
  }

  /** Nước, thuyền và cờ chỉ đường vẫn chạy khi người chơi đang đọc thoại hoặc mở bảng. */
  animate(dt: number, camera: THREE.PerspectiveCamera) {
    const time = waterUniforms.uTime.value
    this.scene.update(time, camera.position)
    this.walker.update(dt, this.speed)
    const [x, z] = layout.spots[nextStep().spot]
    this.marker.position.set(x, (groundHeight(x, z) ?? 1.2) + 2.35 + Math.sin(time * 2.4) * 0.08, z)
    this.marker.rotation.y = time * 1.2
  }

  rest() {
    this.speed = 0
  }

  private look() {
    this.yaw -= input.lookDX * LOOK_SPEED
    this.pitch = THREE.MathUtils.clamp(this.pitch - input.lookDY * LOOK_SPEED, -1.1, 0.75)
    input.lookDX = 0
    input.lookDY = 0
    input.poke = false
  }

  private walk(dt: number) {
    const { moveX, moveY } = input
    const amount = Math.min(1, Math.hypot(moveX, moveY))
    const isWading = this.position.y < -0.15
    const top = (input.sprint ? RUN : WALK) * (isWading ? WADE : 1)
    this.speed += (top * amount - this.speed) * damp(10, dt)
    if (amount < 0.05) return
    const x = (-Math.sin(this.yaw) * moveY + Math.cos(this.yaw) * moveX) / amount
    const z = (-Math.cos(this.yaw) * moveY - Math.sin(this.yaw) * moveX) / amount
    const from = { x: this.position.x, z: this.position.z }
    const to = step(from, x * this.speed * dt, z * this.speed * dt)
    if (to === from) this.speed = 0
    const height = groundHeight(to.x, to.z) ?? this.position.y
    this.position.set(to.x, this.position.y + (height - this.position.y) * damp(14, dt), to.z)
    this.heading += shortest(Math.atan2(-x, -z) - this.heading) * damp(11, dt)
  }

  private placeCamera(dt: number, camera: THREE.PerspectiveCamera) {
    const isThird = getState().view === 'third'
    const eye = new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z)
    const rotation = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')
    const offset = new THREE.Vector3(SIDE, 0.18, BACK).applyEuler(rotation)
    const room = isThird ? roomBehind(eye, offset) : 0
    this.back = room < this.back ? room : this.back + (room - this.back) * damp(4, dt)
    camera.position.copy(eye).addScaledVector(offset, this.back)
    camera.rotation.copy(rotation)
    camera.updateMatrixWorld()
    this.walker.root.visible = this.back > 0.25
    this.walker.root.position.copy(this.position)
    this.walker.root.rotation.y = this.heading + Math.PI
  }

  private updateSpot() {
    const distanceTo = ([x, z]: [number, number]) => Math.hypot(x - this.position.x, z - this.position.z)
    const open = SPOTS.filter(([id, at]) => distanceTo(at) < REACH && spotLabel(id) !== null)
    const spot = open.sort(([, a], [, b]) => distanceTo(a) - distanceTo(b))[0]?.[0] ?? null
    const isPressed = input.grab && !this.wasUsing
    this.wasUsing = input.grab
    setNear(spot)
    setState({ prompt: spot && `E: ${spotLabel(spot)}`, action: spot ? 'grab' : null })
    if (spot && isPressed) interact(spot)
  }

  dispose() {
    setNear(null)
    this.group.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.geometry.dispose()
      for (const material of [mesh.material].flat()) {
        // ảnh trời, sóng nằm trong uniform dùng chung với biển nên không bị đụng tới
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
        material.dispose()
      }
    })
  }
}

/** Camera lùi được bao nhiêu phần trước khi chạm tường hoặc đất. */
function roomBehind(eye: THREE.Vector3, offset: THREE.Vector3) {
  const point = new THREE.Vector3()
  for (let part = 0.1; part <= 1; part += 0.1) {
    point.copy(eye).addScaledVector(offset, part)
    const floor = Math.max(groundHeight(point.x, point.z) ?? 0, 0.1)
    if (point.y < floor + 0.2 || isBlocked(point.x, point.y, point.z, 0.15)) return part - 0.1
  }
  return 1
}

/** Cờ chỉ chỗ cần tới, tự sáng nên thấy được cả trong bóng râm. */
function createMarker() {
  const material = new THREE.MeshBasicMaterial({ color: '#ffb52e' })
  return new THREE.Mesh(new THREE.OctahedronGeometry(0.17).scale(1, 1.5, 1), material)
}
