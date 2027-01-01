import * as THREE from 'three'
import { getState } from '../game/store'
import { input } from '../input/input'
import { BOAT_POSITION } from '../world/boat'
import { waveHeight } from '../world/surface'
import type { World } from '../world/world'
import { cameraReach, findRoom, SHOULDER, type Ball } from './cameraRig'
import { Diver } from './diver'
import type { Player } from './player'

/** Lại gần con mồi thì về góc thứ nhất để bắt, đi xa hơn một chút mới trả lại */
const NEAR_PREY = 3
const LEAVE_PREY = 4
const RETURN_DELAY = 1
/** Camera gần hơn chừng này (phần của SHOULDER) thì thân che hết màn hình: ẩn thân */
const BODY_FROM = 0.4
const HANDS_UNTIL = 0.06
/** camera được trễ sau chỗ thoáng tối đa chừng này (phần của SHOULDER, khoảng 15 cm) */
const LAG = 0.04
/** thợ lặn không lệch khỏi giữa khung hình quá góc này (radian) */
const FRAME_TILT = 0.38

const BOAT: Ball[] = [-1.1, 0, 1.1].map((along) => ({
  center: new THREE.Vector3(BOAT_POSITION.x + Math.sin(0.5) * along, 0, BOAT_POSITION.z + Math.cos(0.5) * along),
  radius: 0.75,
}))

/** Góc nhìn: đặt camera ở mắt hoặc sau vai, và cho biết lúc nào thấy tay, lúc nào thấy cả thân */
export class View {
  diver = new Diver()
  /** mắt thợ lặn trong hệ tọa độ camera: đèn đội đầu bám theo đây */
  eye = new THREE.Vector3()
  /** 0 ở mắt, 1 lùi hết cỡ sau vai */
  private reach = 0
  /** camera đang được nâng hay hạ để tránh mặt nước và đáy */
  private shift = 0
  private nearPrey = false
  private sinceNear = 0
  private offset = new THREE.Vector3()
  private mouthAt = new THREE.Vector3()
  private balls: Ball[] = []
  private world: World | null = null

  get showsHands() {
    return this.reach < HANDS_UNTIL
  }

  /** Chỉ bắt và chọc que được ở góc thứ nhất */
  get blocksCatch() {
    return this.nearPrey && !this.showsHands
  }

  load() {
    return this.diver.load()
  }

  /** Vừa xuống nước hay đổi vùng: nhảy thẳng về đúng chỗ, không lướt qua */
  reset(player: Player) {
    this.nearPrey = false
    this.sinceNear = RETURN_DELAY
    this.reach = 0
    this.shift = 0
    this.diver.snap(player)
  }

  /** Gọi sau khi Player đã đặt camera vào mắt */
  update(dt: number, time: number, camera: THREE.PerspectiveCamera, player: Player, world: World) {
    this.useWorld(world)
    this.watchPrey(dt, player, world)
    const wantsThird = this.diver.ready && getState().view === 'third' && !(this.nearPrey && getState().autoView)
    this.offset.copy(SHOULDER).applyQuaternion(camera.quaternion)
    const waterTop = waveHeight(player.position.x, player.position.z, time)
    const around = { obstacles: this.balls, ground: world.site.height, waterTop }
    const room = findRoom(player.position, this.offset, around)
    this.shift += (room.shift - this.shift) * (1 - Math.exp(-7 * dt))
    this.offset.y += this.shift
    const fits = wantsThird && room.reach > BODY_FROM
    // trong lúc đang nâng lên chỗ thoáng thì áp sát lưng, không nhảy về góc thứ nhất
    this.pull(dt, fits ? Math.max(cameraReach(player.position, this.offset, around), BODY_FROM + 0.05) : 0)
    this.stepBack(camera, player)

    this.diver.root.visible = this.reach > BODY_FROM
    if (!this.diver.ready || this.reach === 0) return
    this.diver.dress(world.zone, getState().upgrades.includes('fins_basic'))
    this.diver.update(dt, player, input.sprint, world.site.height)
  }

  /** Lùi camera, nghiêng thêm nếu thợ lặn sắp ra khỏi khung hình */
  private stepBack(camera: THREE.PerspectiveCamera, player: Player) {
    camera.position.addScaledVector(this.offset, this.reach)
    const toEye = -Math.atan2(this.offset.y, Math.hypot(this.offset.x, this.offset.z))
    const tilt = THREE.MathUtils.clamp(camera.rotation.x, toEye - FRAME_TILT, toEye + FRAME_TILT)
    camera.rotation.x = THREE.MathUtils.lerp(camera.rotation.x, tilt, this.reach)
    camera.updateMatrixWorld()
    camera.worldToLocal(this.eye.copy(player.position))
  }

  /** Ở menu: trả camera lại, cất thân thợ lặn */
  hide() {
    this.diver.root.visible = false
    this.reach = 0
    this.eye.set(0, 0, 0)
  }

  /** Chỗ thả bọt khí, tọa độ thế giới */
  mouth(camera: THREE.Camera) {
    if (this.diver.root.visible) return this.diver.mouth(this.mouthAt)
    return camera.localToWorld(this.mouthAt.set(0.05, -0.22, -0.18).add(this.eye))
  }

  private useWorld(world: World) {
    if (this.world === world) return
    this.world = world
    this.balls = [...world.obstacles, ...BOAT]
  }

  /** Gặp vật cản thì vào nhanh, thoáng rồi thì lùi ra từ từ */
  private pull(dt: number, target: number) {
    const rate = target < this.reach ? 11 : 3.5
    this.reach += (target - this.reach) * (1 - Math.exp(-rate * dt))
    // xoay nhanh cạnh đá: không để camera trễ quá phần lề an toàn
    if (target > 0) this.reach = Math.min(this.reach, target + LAG)
    if (target === 0 && this.reach < 0.01) this.reach = 0
  }

  private watchPrey(dt: number, player: Player, world: World) {
    const limit = this.nearPrey ? LEAVE_PREY : NEAR_PREY
    const isNear = world.creatures.some(({ visible, prey }) => {
      if (prey.state === 'grabbed') return true
      if (!visible || prey.state === 'flee') return false
      const { x, y, z } = prey.position
      return Math.hypot(x - player.position.x, y - player.position.y, z - player.position.z) < limit
    })
    this.sinceNear = isNear ? 0 : this.sinceNear + dt
    this.nearPrey = isNear || this.sinceNear < RETURN_DELAY
  }
}
