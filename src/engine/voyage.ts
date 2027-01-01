import * as THREE from 'three'
import dayData from '../game/data/day.json'
import { getDay, takeSkip } from '../game/day'
import { BOAT_POSITION } from '../world/boat'
import { waveHeight } from '../world/surface'
import { DressUp } from './dressUp'

const { first: FIRST_SEC, later: LATER_SEC } = dayData.goSea.rideSec
const SPEED = 4.2
/** Mắt lúc ngồi ở sạp trước, ngoài tấm bạt, hệ tọa độ của thuyền: mũi là +Z. Ông Tư cầm lái phía sau. */
const SEAT = new THREE.Vector3(0.25, 1.5, 0.75)
/** Người ngồi giữ đầu thăng bằng nên chỉ nghiêng theo thuyền một phần */
const HEAD_ROLL = 0.35

/** Chuyến ra rạn hoặc về bến, ngồi trên thuyền ông Tư nhìn ra. */
export class Voyage {
  private passed = 0
  private rideSec = LATER_SEC
  private hasRidden = false
  private dressUp = new DressUp()

  /** Chuyến ra đầu tiên đi lâu hơn để ngắm biển và nghe ông Tư kể */
  start(boat: THREE.Group) {
    const { isBack, hasCaughtLobster } = getDay()
    this.passed = 0
    this.rideSec = isBack || hasCaughtLobster || this.hasRidden ? LATER_SEC : FIRST_SEC
    this.hasRidden = true
    takeSkip()
    if (!isBack) void this.dressUp.prepare(boat)
  }

  /** Gọi sau khi thuyền đã nhấp nhô theo sóng. Trả về true khi tới nơi và mặc đồ xong. */
  update(dt: number, camera: THREE.PerspectiveCamera, boat: THREE.Group, isHomeward: boolean) {
    const isSkipped = takeSkip()
    if (this.passed >= this.rideSec) return isSkipped || isHomeward || this.dressUp.update(dt, camera, boat)
    this.passed = isSkipped ? this.rideSec : this.passed + dt
    const part = Math.min(1, this.passed / this.rideSec)
    this.moveBoat(boat, part, isHomeward)
    this.placeCamera(camera, boat, part)
    if (part >= 1) setAnchor(boat, !isHomeward)
    return part >= 1 && isHomeward
  }

  /** Ra tới nơi thì chậm dần, lúc về thì rời chỗ neo rồi nhanh dần */
  private moveBoat(boat: THREE.Group, part: number, isHomeward: boolean) {
    const length = SPEED * this.rideSec
    const along = isHomeward ? part ** 1.5 * length : -((1 - part) ** 1.5) * length
    const x = BOAT_POSITION.x + Math.sin(boat.rotation.y) * along
    const z = BOAT_POSITION.z + Math.cos(boat.rotation.y) * along
    boat.position.set(x, waveHeight(x, z, this.passed), z)
    setAnchor(boat, false)
  }

  /** Nhìn qua mạn rồi quay dần về phía mũi */
  private placeCamera(camera: THREE.PerspectiveCamera, boat: THREE.Group, part: number) {
    boat.updateMatrixWorld()
    camera.position.copy(boat.localToWorld(SEAT.clone()))
    const turn = THREE.MathUtils.lerp(0.5, 0.06, THREE.MathUtils.smoothstep(part, 0, 0.7))
    const glance = Math.sin(this.passed * 0.5) * 0.05
    const nod = Math.sin(this.passed * 1.7) * 0.01
    // camera nhìn về -Z nên quay thêm nửa vòng để nhìn theo mũi thuyền
    camera.rotation.set(-0.08 - boat.rotation.x * HEAD_ROLL + nod, boat.rotation.y + Math.PI + turn + glance, -boat.rotation.z * HEAD_ROLL, 'YXZ')
    camera.updateMatrixWorld()
  }

  /** Tới nơi hoặc bỏ qua: thuyền về đúng chỗ neo */
  end(boat: THREE.Group) {
    this.dressUp.end()
    boat.position.set(BOAT_POSITION.x, boat.position.y, BOAT_POSITION.z)
    setAnchor(boat, true)
  }
}

function setAnchor(boat: THREE.Group, isDown: boolean) {
  const line = boat.getObjectByName('anchor_line')
  if (line) line.visible = isDown
}
