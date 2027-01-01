import * as THREE from 'three'
import { getCareer } from '../game/career/career'
import { GEAR } from '../game/career/rules'
import type { Gear } from '../game/career/types'
import { setDressing } from '../game/day'
import { Walker } from '../world/shore/walker'

const SHOT_SEC = 1.5
const LAST_SHOT_SEC = 2.2
/** Chỗ Bảy đứng trên sạp trước, hệ tọa độ của thuyền: mũi là +Z */
const STAND = new THREE.Vector3(0, 0.2, 1)

/** Mỗi món một góc máy: chỗ đặt máy và chỗ nhìn, so với bàn chân Bảy. Kính đeo sau cùng. */
const SHOTS = [
  { group: 'tank', from: [0.9, 1.75, -1.25], at: [0, 1.2, 0] },
  { group: 'mask', from: [0.32, 1.66, 0.74], at: [0, 1.56, 0] },
] as const

/** Món xịn nhất đang có trong một nhóm đồ, không kể tay không chân trần */
const bestOf = (group: string) => GEAR.filter((item) => item.group === group && item.price > 0 && getCareer().gear.includes(item.id)).at(-1)

interface Shot {
  from: readonly number[]
  at: readonly number[]
  item: Gear
}

/** Cảnh ngắn trên thuyền trước khi xuống nước: Bảy mặc từng món đã mua. Chưa mua gì thì không có cảnh. */
export class DressUp {
  private walker: Walker | null = null
  private shots: Shot[] = []
  private passed = 0
  /** đồ đã mặc ở lần trước: không sắm gì thêm thì chỉ còn cảnh đeo kính */
  private seen = ''
  private point = new THREE.Vector3()

  /** Gọi lúc thuyền vừa rời bến để model kịp tải */
  async prepare(boat: THREE.Group) {
    this.end()
    const shots = SHOTS.flatMap(({ group, from, at }) => {
      const item = bestOf(group)
      return item ? [{ from, at, item }] : []
    })
    const names = shots.map(({ item }) => item.id).join()
    this.shots = names === this.seen ? shots.slice(-1) : shots
    this.seen = names
    this.passed = 0
    if (!shots.length) return
    const walker = new Walker()
    this.walker = walker
    walker.root.position.copy(STAND)
    walker.root.visible = false
    await walker.load()
    if (this.walker !== walker) return
    // ván ngồi che bàn chân nên chân vịt mang sẵn, không có góc máy riêng
    if (bestOf('fins')) walker.putOn('fins')
    shots.filter((shot) => !this.shots.includes(shot)).forEach(({ item }) => walker.putOn(item.group))
    boat.add(walker.root)
  }

  /** Trả về true khi mặc xong, hoặc không có gì để mặc */
  update(dt: number, camera: THREE.PerspectiveCamera, boat: THREE.Group) {
    const { walker } = this
    if (!walker?.root.parent) return true
    const index = Math.min(this.shots.length - 1, Math.floor(this.passed / SHOT_SEC))
    const isLast = index === this.shots.length - 1
    const time = this.passed - index * SHOT_SEC
    if (isLast && time >= LAST_SHOT_SEC) return true
    const shot = this.shots[index]
    walker.root.visible = true
    walker.putOn(shot.item.group)
    setDressing(shot.item.name)
    walker.update(dt, 0, false)
    // hai tay còn giữ kính trên mặt rồi mới buông xuống
    if (shot.item.group === 'mask') walker.raiseHands(1 - THREE.MathUtils.smoothstep(time, 0.9, 1.6))
    this.aim(camera, boat, shot, time)
    this.passed += dt
    return false
  }

  /** Máy lướt chậm vào gần, thuyền nhấp nhô thì máy nhấp nhô theo */
  private aim(camera: THREE.PerspectiveCamera, boat: THREE.Group, { from, at }: Shot, time: number) {
    boat.updateMatrixWorld()
    const near = 1 - time * 0.05
    camera.position.copy(boat.localToWorld(this.point.fromArray(from).multiplyScalar(near).add(STAND)))
    camera.position.y += from[1] * (1 - near)
    camera.lookAt(boat.localToWorld(this.point.fromArray(at).add(STAND)))
    camera.updateMatrixWorld()
  }

  end() {
    setDressing(null)
    this.walker?.root.removeFromParent()
    this.walker = null
  }
}
