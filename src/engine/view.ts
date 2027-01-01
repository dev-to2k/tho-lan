import * as THREE from 'three'
import { getCareer } from '../game/career/career'
import { isCareer, isTrialBay } from '../game/save'
import { getState } from '../game/store'
import { input } from '../input/input'
import { BOAT_POSITION } from '../world/boat'
import { distanceTo } from '../world/prey'
import { waveHeight } from '../world/surface'
import type { World } from '../world/world'
import { isWading } from './wade'
import { cameraReach, findRoom, SHOULDER, type Ball } from './cameraRig'
import { Diver } from './diver'
import type { Player } from './player'

/** Áp sát tôm, cua thì về góc thứ nhất để bắt, đi xa hơn một chút mới trả lại */
const NEAR_PREY = 3
const LEAVE_PREY = 4
const RETURN_DELAY = 1
const ROOM_DELAY = 3
/** Camera gần hơn chừng này (phần của SHOULDER) thì thân che hết màn hình: ẩn thân */
const BODY_FROM = 0.28
const HANDS_UNTIL = 0.06
/** camera được trễ sau chỗ thoáng tối đa chừng này (phần của SHOULDER, khoảng 15 cm) */
const LAG = 0.04
/** thợ lặn không lên cao hơn giữa khung hình quá góc này (radian) */
const FRAME_ABOVE = 0.1
/** và đầu không thấp hơn quá góc này, để chân còn nằm trên bảng gợi ý với lời thoại ở đáy màn hình */
const FRAME_BELOW = 0.06

/** SHOULDER đo ở góc dọc này. Góc hẹp hơn thì lùi thêm, để thợ lặn luôn to như nhau và không mất chân */
const SHOULDER_FOV = 68
/** chân vịt dài nhô về phía camera */
const LONG_FINS = 1.15

const halfTan = (degrees: number) => Math.tan(THREE.MathUtils.degToRad(degrees / 2))

const UP = new THREE.Vector3(0, 1, 0)

/** Lùi xa nhất khi camera vừa nâng lên vừa lách, mét */
const CAMERA_ROOM = 3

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
  /** góc camera đang lách sang bên để tránh đá */
  private swing = 0
  /** có tôm hay cua trong tầm */
  private nearPrey = false
  /** đang áp sát: nhìn gần để bắt */
  private closeUp = false
  private sinceNear = 0
  private room = { shift: 0, swing: 0, reach: 1 }
  private isRoomDue = false
  private sinceTight = 0
  private offset = new THREE.Vector3()
  private mouthAt = new THREE.Vector3()
  private world: World | null = null

  get showsHands() {
    return this.reach < HANDS_UNTIL
  }

  /** Tôm, cua chỉ bắt và chọc que được ở góc thứ nhất */
  get blocksCatch() {
    return this.nearPrey && !this.showsHands
  }

  load() {
    return this.diver.load()
  }

  /** Vừa xuống nước hay đổi vùng: nhảy thẳng về đúng chỗ, không lướt qua */
  reset(player: Player) {
    this.nearPrey = false
    this.closeUp = false
    this.sinceNear = RETURN_DELAY
    this.sinceTight = ROOM_DELAY
    this.reach = 0
    this.shift = 0
    this.swing = 0
    this.diver.snap(player)
  }

  /** Gọi sau khi Player đã đặt camera vào mắt */
  update(dt: number, time: number, camera: THREE.PerspectiveCamera, player: Player, world: World) {
    this.useWorld(world)
    this.watchPrey(dt, player, world)
    const wantsThird = this.diver.ready && getState().view === 'third' && !(this.closeUp && getState().autoView)
    const back = Math.max(0.85, halfTan(SHOULDER_FOV) / halfTan(camera.fov)) * (this.diver.hasLongFins ? LONG_FINS : 1)
    this.offset.copy(SHOULDER).multiplyScalar(back).applyQuaternion(camera.quaternion)
    const waterTop = waveHeight(player.position.x, player.position.z, time)
    const rocks = world.solids.around(player.position, this.offset.length() + CAMERA_ROOM)
    const around = { obstacles: isWading() ? [] : BOAT, clearance: (at: THREE.Vector3, limit: number) => rocks.clearance(at, limit), ground: world.site.height, waterTop }
    // tìm chỗ thoáng tốn nhất nên làm cách khung; nâng và lách vốn đã được làm mượt ở dưới
    this.isRoomDue = wantsThird && !this.isRoomDue
    if (this.isRoomDue) this.room = findRoom(player.position, this.offset, around)
    const { room } = this
    this.shift += (room.shift - this.shift) * (1 - Math.exp(-7 * dt))
    this.swing += (room.swing - this.swing) * (1 - Math.exp(-5 * dt))
    this.offset.applyAxisAngle(UP, this.swing)
    this.sink()
    // hết chỗ thì vào mắt ngay, nhưng phải thoáng liên tục một lúc mới lùi ra, để góc nhìn không nhảy qua lại
    this.sinceTight = room.reach > BODY_FROM ? this.sinceTight + dt : 0
    const fits = wantsThird && this.sinceTight > ROOM_DELAY
    // trong lúc đang nâng lên chỗ thoáng thì áp sát lưng, không nhảy về góc thứ nhất
    this.pull(dt, fits ? Math.max(cameraReach(player.position, this.offset, around), BODY_FROM + 0.05) : 0)
    this.stepBack(camera, player)

    this.diver.root.visible = this.reach > BODY_FROM
    if (!this.diver.ready || this.reach === 0) return
    if (this.diver.root.visible) this.carryCatch(player, world)
    this.diver.dress(isCareer() ? getCareer().gear : getState().upgrades, isTrialBay())
    this.diver.update(dt, player, input.sprint, world.site.height)
  }

  /** Nâng hay hạ camera. Bị mặt nước ép xuống gần thợ lặn thì lùi ngang ra bù, để chân không choán màn hình */
  private sink() {
    const full = this.offset.length()
    this.offset.y += this.shift
    const flat = Math.hypot(this.offset.x, this.offset.z)
    if (this.shift >= 0 || flat < 0.01 || Math.abs(this.offset.y) >= full) return
    const wanted = Math.sqrt(full * full - this.offset.y * this.offset.y)
    const stretch = Math.max(1, wanted / flat)
    this.offset.x *= stretch
    this.offset.z *= stretch
  }

  /** Lùi camera, nghiêng thêm nếu thợ lặn sắp ra khỏi khung hình */
  private stepBack(camera: THREE.PerspectiveCamera, player: Player) {
    camera.position.addScaledVector(this.offset, this.reach)
    const toEye = -Math.atan2(this.offset.y, Math.hypot(this.offset.x, this.offset.z))
    const tilt = THREE.MathUtils.clamp(camera.rotation.x, toEye - FRAME_ABOVE, toEye + FRAME_BELOW)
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
  }

  /** Gặp vật cản thì vào nhanh, thoáng rồi thì lùi ra từ từ */
  private pull(dt: number, target: number) {
    const rate = target < this.reach ? 11 : 3.5
    this.reach += (target - this.reach) * (1 - Math.exp(-rate * dt))
    // xoay nhanh cạnh đá: không để camera trễ quá phần lề an toàn
    if (target > 0) this.reach = Math.min(this.reach, target + LAG)
    if (target === 0 && this.reach < 0.01) this.reach = 0
  }

  /** Ốc nhặt được ở cả hai góc. Tôm, cua: giữ nút áp sát thì vào góc thứ nhất, ở lại tới khi đi xa */
  private watchPrey(dt: number, player: Player, world: World) {
    const limit = this.closeUp ? LEAVE_PREY : NEAR_PREY
    this.nearPrey = world.creatures.some(({ visible, prey, species }) => {
      if (species === 'top_shell') return false
      if (prey.state === 'grabbed') return true
      if (!visible || prey.state === 'flee') return false
      return distanceTo(prey, player.position) < limit
    })
    this.sinceNear = this.nearPrey ? 0 : this.sinceNear + dt
    this.closeUp = this.closeUp ? this.sinceNear < RETURN_DELAY : this.nearPrey && input.sneak
  }

  /** Hunt giơ con vừa bắt trước camera; ở góc thứ ba thì đưa về trước ngực thợ lặn */
  private carryCatch({ position, yaw }: Player, world: World) {
    const held = world.creatures.find(({ prey }) => prey.state === 'grabbed')
    held?.object.position.set(position.x - Math.sin(yaw) * 0.5, position.y - 0.25, position.z - Math.cos(yaw) * 0.5)
  }
}
