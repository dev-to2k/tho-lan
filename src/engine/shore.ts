import * as THREE from 'three'
import { boatStage, getDay, hasFatherBoat, nextStep, setFlagSide, setNear, takeTravel, todayPlan, type SpotId } from '../game/day'
import { arrive, interact, spotLabel } from '../game/dayActions'
import { emit, setState } from '../game/store'
import type { Quality } from '../game/types'
import { input } from '../input/input'
import { groundHeight, isBlocked, step } from '../world/shore/ground'
import { findPath } from '../world/shore/findPath'
import { Daylight } from '../world/shore/daylight'
import { createBasket, createHarbour, facing } from '../world/shore/harbour'
import layout from '../world/shore/layout.json'
import { Walker } from '../world/shore/walker'
import { waterUniforms } from './water'

const LOOK_SPEED = 0.0022
const WALK = 2.3
const RUN = 4.6
const CARRY = 1.35 // vác giỏ cá đầy, không chạy được
const BASKET_STAY = 6 // giây giỏ cá còn nằm trên cân
const WADE = 0.45 // lội nước chậm còn chừng này
const EYE = 1.6
const BACK = 3.3
const SIDE = 0.45
const REACH = 1.9
const FLAG_SEEN = 0.65 // cờ lệch quá góc này thì nằm ngoài khung hình
const TURN_REACHED = 0.7 // tới gần chỗ rẽ chừng này thì cờ nhảy sang chặng sau
const NEAR = 3.8 // tới gần chừng này thì cảnh thoại ở chỗ đó bắt đầu
/** Mở màn: vác giỏ cá từ chân cầu tới cân, khoảng 8 m */
const OPENING = { at: [2.4, 1.6], look: layout.spots.scale }

/** Chỗ ngắm thuyền của cha: trên bãi, hoặc mép nước khi thuyền đã nổi */
const BEACH_VIEW = { at: [-6.1, -5.7], look: [-2, -5] }
const AFLOAT_VIEW = { at: [-3.2, 2.2], look: [1.5, 8] }

/** Chỗ bước từ cầu xuống thuyền của cha, neo phía bên kia cầu so với ghe ông Tư */
const OWN_BOAT = [1.75, 7.8]

const SCALE_PAN = [9.2, 2.26, -2.6] as const

/** Đứng trước mặt người nào thì nói chuyện được với người đó */
const beside = (id: string) => {
  const { at, look } = layout.people.find((person) => person.id === id)!
  const turn = facing(at, look)
  return [at[0] + Math.sin(turn), at[2] + Math.cos(turn)]
}
const PLACES: Record<SpotId, number[]> = { ...layout.spots, may: beside('npc_may'), hai: beside('npc_hai') }
const SPOT_IDS = Object.keys(PLACES) as SpotId[]
const spotAt = (id: SpotId) => (id === 'boat' && hasFatherBoat() ? OWN_BOAT : PLACES[id])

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
  private scene: Awaited<ReturnType<typeof createHarbour>>
  /** những chỗ đang đứng gần, để chỉ báo một lần lúc vừa tới */
  private around = new Set<SpotId>()
  private marker = createMarker()
  private basket = createBasket()
  private basketLeft = 0
  /** quãng đi được thật trong khung này, vướng tường thì bằng 0 */
  private moved = 0
  private daylight = new Daylight()
  private flagAt = [0, 0]
  private flagSpot: SpotId | null = null
  private flagAge = 0

  private constructor(scene: Awaited<ReturnType<typeof createHarbour>>) {
    this.scene = scene
  }

  static async create(quality: Quality) {
    const shore = new Shore(await createHarbour(quality))
    await shore.walker.load()
    shore.group.add(shore.scene.group, shore.walker.root, shore.marker, shore.basket)
    shore.group.traverse((node) => {
      if (quality === 'low' && !node.userData.shadesPhone) node.castShadow = false
    })
    shore.enter()
    return shore
  }

  /** Sáng thì ở nhà. Chiều thì ở chỗ vừa lên bờ. */
  enter() {
    const { morning, landing } = layout.spawn
    const { carrying, part, isBack } = getDay()
    if (carrying) return this.standAt(OPENING)
    if (part === 'morning' && !isBack) return this.standAt(morning)
    this.standAt(todayPlan().go === 'wade' ? { at: layout.spots.beach, look: [0, -4] } : landing)
  }

  /** Đi nhanh: đứng ngay chỗ vừa chọn, quay mặt vào việc */
  private travel() {
    const spot = takeTravel()
    if (!spot) return
    if (spot === 'father_boat') return this.standAt(boatStage() === 3 ? AFLOAT_VIEW : BEACH_VIEW)
    const at = spotAt(spot)
    this.standAt({ at, look: [at[0], at[1] + (spot === 'boat' ? 3 : -3)] })
  }

  standAt({ at, look }: { at: number[]; look: number[] }) {
    this.position.set(at[0], groundHeight(at[0], at[1]), at[1])
    this.heading = facing(at, look) + Math.PI
    this.yaw = this.heading
    this.pitch = -0.12
    this.wasUsing = true
    this.around.clear()
    // tay vuốt lúc bảng còn mở không được làm lệch góc nhìn
    input.lookDX = 0
    input.lookDY = 0
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    this.travel()
    this.look()
    this.walk(dt)
    this.placeCamera(dt, camera)
    this.updateSpot()
    this.animate(dt, camera)
  }

  /** Nước, thuyền và cờ chỉ đường vẫn chạy khi người chơi đang đọc thoại hoặc mở bảng. */
  animate(dt: number, camera: THREE.PerspectiveCamera) {
    const time = waterUniforms.uTime.value
    this.scene.update(time, dt, camera.position, this.position, getDay().part)
    this.daylight.follow(getDay().part, this.group.parent)
    const hasStepped = this.walker.update(dt, dt > 0 ? this.moved / dt : 0, getDay().carrying)
    if (hasStepped) emit({ type: 'step', ground: groundKind(this.position), isRunning: this.speed > WALK + 0.5 })
    this.moved = 0
    this.placeBasket(dt)
    const [x, z] = this.nextTurn(dt)
    this.marker.position.set(x, groundHeight(x, z) + 2.35 + Math.sin(time * 2.4) * 0.08, z)
    this.marker.rotation.y = time * 1.2
    this.pointToFlag(x, z)
  }

  /** Cờ ở ngoài khung hình thì báo cho giao diện biết phải quay bên nào. */
  private pointToFlag(x: number, z: number) {
    const turn = shortest(Math.atan2(this.position.x - x, this.position.z - z) - this.yaw)
    const side = turn > 0 ? 'left' : 'right'
    const flagSide = Math.abs(turn) > FLAG_SEEN ? side : null
    if (flagSide !== getDay().flagSide) setFlagSide(flagSide)
  }

  /** Cờ đứng ở chỗ rẽ kế tiếp, để đi thẳng tới cờ là không vướng. Nửa giây mới tìm đường lại một lần. */
  private nextTurn(dt: number) {
    const { spot } = nextStep()
    this.flagAge -= dt
    if (this.flagAge > 0 && spot === this.flagSpot) return this.flagAt
    const goal = spotAt(spot)
    const turns = findPath([this.position.x, this.position.z], goal)?.slice(1, -1) ?? []
    const isAhead = ([x, z]: number[]) => Math.hypot(x - this.position.x, z - this.position.z) > TURN_REACHED
    this.flagAt = turns.find(isAhead) ?? goal
    this.flagSpot = spot
    this.flagAge = 0.5
    return this.flagAt
  }

  /** Giỏ theo tay khi đang vác, đặt xuống thì nằm trên cân một lúc. */
  private placeBasket(dt: number) {
    if (getDay().carrying) {
      this.basketLeft = BASKET_STAY
      this.walker.holdPoint(this.basket.position)
      this.basket.rotation.y = this.walker.root.rotation.y
    } else {
      this.basketLeft -= dt
      this.basket.position.set(...SCALE_PAN)
    }
    this.basket.visible = this.basketLeft > 0 && (this.walker.root.visible || !getDay().carrying)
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
    const pace = input.sprint ? RUN : WALK
    const top = (getDay().carrying ? CARRY : pace) * (isWading ? WADE : 1)
    this.speed += (top * amount - this.speed) * damp(10, dt)
    if (amount < 0.05) return
    const x = (-Math.sin(this.yaw) * moveY + Math.cos(this.yaw) * moveX) / amount
    const z = (-Math.cos(this.yaw) * moveY - Math.sin(this.yaw) * moveX) / amount
    const from = { x: this.position.x, z: this.position.z }
    const to = step(from, x * this.speed * dt, z * this.speed * dt)
    if (to === from) this.speed = 0
    this.moved = Math.hypot(to.x - from.x, to.z - from.z)
    const height = groundHeight(to.x, to.z)
    this.position.set(to.x, this.position.y + (height - this.position.y) * damp(14, dt), to.z)
    this.heading += shortest(Math.atan2(-x, -z) - this.heading) * damp(11, dt)
  }

  placeCamera(dt: number, camera: THREE.PerspectiveCamera) {
    const eye = new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z)
    const rotation = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')
    const offset = new THREE.Vector3(SIDE, 0.18, BACK).applyEuler(rotation)
    const room = roomBehind(eye, offset)
    this.back = room < this.back ? room : this.back + (room - this.back) * damp(4, dt)
    camera.position.copy(eye).addScaledVector(offset, this.back)
    camera.rotation.copy(rotation)
    camera.updateMatrixWorld()
    this.walker.root.visible = this.back > 0.25
    this.walker.root.position.copy(this.position)
    this.walker.root.rotation.y = this.heading + Math.PI
  }

  private updateSpot() {
    const distanceTo = ([x, z]: number[]) => Math.hypot(x - this.position.x, z - this.position.z)
    const open = SPOT_IDS.filter((id) => distanceTo(spotAt(id)) < REACH && spotLabel(id) !== null)
    const spot = open.sort((a, b) => distanceTo(spotAt(a)) - distanceTo(spotAt(b)))[0] ?? null
    for (const id of SPOT_IDS) {
      const isNear = distanceTo(spotAt(id)) < NEAR
      if (isNear && !this.around.has(id)) arrive(id)
      if (isNear) this.around.add(id)
      else this.around.delete(id)
    }
    const isPressed = input.grab && !this.wasUsing
    this.wasUsing = input.grab
    setNear(spot)
    setState({ prompt: spot && `E: ${spotLabel(spot)}`, action: spot ? 'grab' : null })
    if (!spot || !isPressed) return
    // đặt giỏ xong mới tính là tới bảng, dù bảng nằm sát cân
    if (getDay().carrying) this.around.clear()
    interact(spot)
  }

  dispose() {
    this.daylight.restore()
    this.scene.dispose()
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

/** Tiếng chân: sàn gỗ và bờ kè là nền cứng, còn lại là cát. */
function groundKind({ x, y, z }: THREE.Vector3) {
  if (y < -0.05) return 'wade'
  const isHard = layout.decks.some((deck) => x >= deck.x[0] && x <= deck.x[1] && z >= deck.z[0] && z <= deck.z[1])
  return isHard ? 'wood' : 'sand'
}

/** Camera lùi được bao nhiêu phần trước khi chạm tường hoặc đất. */
function roomBehind(eye: THREE.Vector3, offset: THREE.Vector3) {
  const point = new THREE.Vector3()
  for (let part = 0.1; part <= 1; part += 0.1) {
    point.copy(eye).addScaledVector(offset, part)
    // đứng trên cầu mà ngước lên thì máy không được chui xuống gầm cầu
    const floor = Math.max(groundHeight(point.x, point.z), 0.1, eye.y - EYE - 0.1)
    if (point.y < floor + 0.2 || isBlocked(point.x, point.y, point.z, 0.15)) return part - 0.1
  }
  return 1
}

/** Cờ chỉ chỗ cần tới, tự sáng nên thấy được cả trong bóng râm. */
function createMarker() {
  const material = new THREE.MeshBasicMaterial({ color: '#ffb52e' })
  return new THREE.Mesh(new THREE.OctahedronGeometry(0.17).scale(1, 1.5, 1), material)
}
