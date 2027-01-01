import * as THREE from 'three'
import { loadOptional } from '../../engine/assets'
import { PARTS, wornParts, type Part } from '../../engine/outfit'
import { underwater } from '../../engine/water'
import { getCareer } from '../../game/career/career'
import { getState } from '../../game/store'

const FADE = 0.2
/** Đồ lặn cởi ra khi lên bờ */
const WATER_GEAR: Part[] = ['tank', 'snorkel', 'fins', 'mask', 'mask_old', 'bag', 'belt']
/** Tốc độ đi thật của từng clip, m/s */
const CLIP_SPEED: Record<string, number> = { walk: 1.3, stride: 2.2, run: 3, carry: 1 }
const RUN_FROM = 2.8 // nhanh hơn chừng này m/s thì dùng clip chạy
const ARMS = /^(shoulder|upperarm|forearm|hand|fingers)_/
const SIDES = [['l', 1], ['r', -1]] as const

// Số đo lấy từ xương trong diver.glb, gốc ở hông, mặt trước là +Z, tay chân trái là +X
const HIP_HEIGHT = 0.932
const ANKLE = 0.071 // cổ chân cao hơn lòng bàn chân
const BALL = 0.13 // ức bàn chân ở trước cổ chân
const HEEL = -0.06
const THIGH = 0.43
const SHIN = 0.437
const REST = {
  thigh: [0.043, -0.426, 0.035],
  shin: [0.044, -0.435, -0.012],
  upperarm: [0.167, -0.192, -0.002],
  forearm: [0.133, -0.126, 0.188],
  hand: [0.411, -0.456, 0.789],
  palm: [-0.74, -0.66, -0.06],
}
/** Chỗ ôm giỏ cá, so với mặt đất dưới chân */
const BASKET_HOLD = new THREE.Vector3(0, 0.95, 0.37)
/** Đáy giỏ so với hai bàn tay, khi dùng clip carry */
const BASKET_FROM_HANDS = new THREE.Vector3(0, -0.12, 0.08)

const { lerp, smoothstep } = THREE.MathUtils
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const euler = (x: number, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'))
const unit = ([x, y, z]: number[], side = 1) => new THREE.Vector3(x * side, y, z).normalize()

/** Hệ trục của bàn tay: hướng ngón và hướng lòng bàn tay. */
function handFrame(along: THREE.Vector3, palm: THREE.Vector3) {
  const normal = palm.clone().addScaledVector(along, -palm.dot(along)).normalize()
  return new THREE.Matrix4().makeBasis(along, normal, new THREE.Vector3().crossVectors(along, normal))
}

/** Một bàn chân trong nhịp bước. part chạy 0..1: chạm gót, lăn qua ức, nhấc lên đưa tới. */
function footStep(part: number, stance: number, length: number, run: number) {
  const sweep = length * stance
  const front = sweep * 0.42
  const toeOff = lerp(0.75, 1, run)
  const strike = lerp(-0.3, 0.05, run)
  if (part < stance) {
    const t = part / stance
    const pitch = t < 0.2 ? lerp(strike, 0, t / 0.2) : toeOff * smoothstep(t, 0.5, 1)
    return { z: front - part * length, pitch, lift: 0 }
  }
  const t = (part - stance) / (1 - stance)
  const pitch = lerp(toeOff, strike, smoothstep(t, 0.1, 0.9))
  return { z: lerp(front - sweep, front, smoothstep(t, 0, 1)), pitch, lift: Math.sin(Math.PI * t) * lerp(0.05, 0.24, run) }
}

/** Đứng yên mà vẫn ôm giỏ: thân và chân của stand, hai tay của carry. */
export function standHolding(stand: THREE.AnimationClip, carry: THREE.AnimationClip) {
  const legs = stand.tracks.filter(({ name }) => !ARMS.test(name))
  return new THREE.AnimationClip('hold', -1, [...legs, ...carry.tracks.filter(({ name }) => ARMS.test(name))])
}

/** Bảy trên cạn. Model chưa có clip stand, walk, run thì tự cử động xương. */
export class Walker {
  root = new THREE.Group()
  private bones = new Map<string, THREE.Object3D>()
  private actions = new Map<string, THREE.AnimationAction>()
  private mixer: THREE.AnimationMixer | null = null
  private clip = ''
  private stride = 0
  private pace = 0
  private hold = 0
  private time = 0
  /** món đang có lúc mặc lần cuối */
  private owned: string | null = null

  async load() {
    const gltf = await loadOptional('diver/diver.glb')
    if (!gltf) return
    gltf.scene.traverse((node) => {
      this.bones.set(node.name, node)
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      underwater(mesh.material as THREE.MeshStandardMaterial)
      if ((mesh.material as THREE.Material).name === 'toc') (mesh.material as THREE.Material).alphaToCoverage = true
    })
    this.root.add(gltf.scene)
    this.dress()
    this.mixer = new THREE.AnimationMixer(gltf.scene)
    const { animations } = gltf
    const [stand, carry] = ['stand', 'carry'].map((name) => animations.find((clip) => clip.name === name))
    const clips = stand && carry ? [...animations, standHolding(stand, carry)] : animations
    clips.forEach((clip) => this.actions.set(clip.name, this.mixer!.clipAction(clip)))
    if (!this.actions.has('walk')) SIDES.forEach(([side, sign]) => this.closeFingers(side, sign))
  }

  /** Mặc theo món đã mua, cởi đồ lặn. Phần không có trong PARTS là thân, luôn hiện. */
  private dress() {
    const owned = [...getState().upgrades, ...getCareer().gear]
    if (owned.join() === this.owned) return
    this.owned = owned.join()
    const worn = wornParts(owned, false)
    let lowest = 0
    for (const node of this.bones.values()) {
      if (!(node instanceof THREE.Mesh)) continue
      const part = PARTS.find((name) => name === node.name)
      node.visible = !part || (worn.has(part) && !WATER_GEAR.includes(part))
      node.geometry.computeBoundingBox()
      if (node.visible) lowest = Math.min(lowest, node.geometry.boundingBox!.min.y)
    }
    // gốc model ở hông: nâng lên để lòng bàn chân chạm đất
    this.root.children[0].position.y = -lowest
  }

  /** Mặc thêm một món đồ lặn. Model cũ chưa có kính lặn cũ thì mượn kính mới. */
  putOn(group: string) {
    const names = group === 'mask' ? ['mask_old', 'mask'] : [group]
    const node = names.map((name) => this.bones.get(name)).find(Boolean)
    if (node) node.visible = true
  }

  /** Đưa hai tay lên mặt như đang chỉnh kính, gọi sau update. amount 0..1 */
  raiseHands(amount: number) {
    const chest = this.bones.get('chest')
    if (!chest || amount === 0) return
    this.root.updateMatrixWorld(true)
    const body = this.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(chest.getWorldQuaternion(new THREE.Quaternion()))
    for (const [side, sign] of SIDES) {
      const arm = ['upperarm', 'forearm', 'hand'].map((name) => this.bones.get(`${name}_${side}`)!)
      const before = arm.map((bone) => bone.quaternion.clone())
      const upperarm = this.aim('upperarm', side, sign, body, unit([0.45, -0.3, 0.8], sign))
      const forearm = this.aim('forearm', side, sign, upperarm, unit([-0.55, 0.8, -0.1], sign))
      const rest = handFrame(unit(REST.hand, sign), unit(REST.palm, sign))
      const wanted = handFrame(unit([-0.55, 0.8, -0.2], sign), unit([-0.5, -0.3, -0.8], sign))
      this.turn(`hand_${side}`, forearm, new THREE.Quaternion().setFromRotationMatrix(wanted.multiply(rest.invert())))
      arm.forEach((bone, i) => bone.quaternion.slerpQuaternions(before[i], bone.quaternion.clone(), amount))
    }
  }

  /** Chỗ đặt đáy giỏ cá, tính theo thế giới. */
  holdPoint(target: THREE.Vector3) {
    const hands = SIDES.map(([side]) => this.bones.get(`hand_${side}`))
    const [left, right] = hands
    if (!this.actions.has('carry') || !left || !right) return this.root.localToWorld(target.copy(BASKET_HOLD))
    this.root.updateMatrixWorld(true)
    left.getWorldPosition(target).lerp(right.getWorldPosition(new THREE.Vector3()), 0.5)
    return target.add(BASKET_FROM_HANDS.clone().applyQuaternion(this.root.quaternion))
  }

  /** speed là tốc độ đi được thật, m/s. Trả về true đúng khung có bàn chân chạm đất. */
  update(dt: number, speed: number, isCarrying: boolean) {
    this.time += dt
    this.pace += (speed - this.pace) * damp(9, dt)
    this.hold += (Number(isCarrying) - this.hold) * damp(7, dt)
    if (!this.root.children[0]) return false
    this.dress()
    if (this.actions.has('walk')) return this.play(dt, speed, isCarrying)
    const before = Math.floor(this.stride * 2)
    this.stride += (speed * dt) / this.strideLength()
    this.pose()
    return Math.floor(this.stride * 2) > before
  }

  /** Hai bước chân dài bao nhiêu mét: đi 1,5 m, chạy khoảng 2,6 m. */
  private strideLength() {
    return 0.4 + 0.48 * Math.min(this.pace, 4.6)
  }

  private pickClip(speed: number, isCarrying: boolean) {
    const isMoving = speed > 0.1
    if (isCarrying && this.actions.has('carry')) return isMoving ? 'carry' : 'hold'
    if (!isMoving) return 'stand'
    if (speed > RUN_FROM) return 'run'
    return this.actions.has('stride') ? 'stride' : 'walk'
  }

  /** Clip chạy nhanh chậm theo tốc độ thật. Mỗi vòng clip có hai lần bàn chân chạm đất. */
  private play(dt: number, speed: number, isCarrying: boolean) {
    const name = this.pickClip(speed, isCarrying)
    const action = this.actions.get(name)
    if (!action) return false
    if (name !== this.clip) {
      this.actions.get(this.clip)?.fadeOut(FADE)
      action.reset().fadeIn(this.clip ? FADE : 0).play()
      this.clip = name
    }
    const clipSpeed = CLIP_SPEED[name]
    action.timeScale = clipSpeed ? speed / clipSpeed : 1
    const half = action.getClip().duration / 2
    const before = Math.floor(action.time / half)
    this.mixer!.update(dt)
    return clipSpeed !== undefined && Math.floor(action.time / half) !== before
  }

  /** Xoay xương tới hướng tính theo cả người, parent là hướng của xương cha. */
  private turn(bone: string, parent: THREE.Quaternion, wanted: THREE.Quaternion) {
    this.bones.get(bone)?.quaternion.copy(parent).invert().multiply(wanted)
    return wanted
  }

  private aim(bone: 'thigh' | 'shin' | 'upperarm' | 'forearm', side: string, sign: number, parent: THREE.Quaternion, along: THREE.Vector3) {
    return this.turn(`${bone}_${side}`, parent, new THREE.Quaternion().setFromUnitVectors(unit(REST[bone], sign), along))
  }

  /** Model xòe ngón: ép các ngón lại gần nhau rồi cong nhẹ. */
  private closeFingers(side: string, sign: number) {
    const bone = this.bones.get(`fingers_${side}`)
    if (!bone) return
    const frame = handFrame(unit(REST.hand, sign), unit(REST.palm, sign))
    const curl = new THREE.Matrix4().makeRotationZ(0.7)
    const squeeze = new THREE.Matrix4().makeScale(1, 1, 0.65)
    bone.matrixAutoUpdate = false
    bone.matrix.copy(frame).multiply(curl).multiply(squeeze).multiply(frame.clone().invert()).setPosition(bone.position)
  }

  private pose() {
    const run = smoothstep(this.pace, 2.6, 4.2)
    const walk = smoothstep(this.pace, 0.1, 0.9)
    const cycle = this.stride * Math.PI * 2
    const stance = lerp(0.6, 0.37, run)
    const breath = Math.sin(this.time * 1.7)
    const bounce = lerp(-0.018 * Math.cos(cycle * 2), -0.035 * Math.cos(cycle * 2 - stance * Math.PI * 2), run)

    const hips = this.bones.get('hips')!
    hips.position.set(Math.sin(cycle) * 0.014 * walk, walk * (bounce - lerp(0.045, 0.07, run)) - 0.006, 0)
    const pelvis = euler(0.05 * run, -0.1 * Math.cos(cycle) * walk, 0)
    hips.quaternion.copy(pelvis)
    for (const [side, sign] of SIDES) this.poseLeg(side, sign, pelvis, { run, walk, stance })

    const lean = lerp(0.03 * walk, 0.2, run) - 0.07 * this.hold
    const twist = Math.cos(cycle) * walk * lerp(0.09, 0.2, run) * (1 - this.hold * 0.8)
    const spine = this.turn('spine', pelvis, euler(lean * 0.6, twist * 0.3))
    const chest = this.turn('chest', spine, euler(lean + breath * 0.012, twist))
    const neck = this.turn('neck', chest, euler(lean * 0.5, twist * 0.4))
    this.turn('head', neck, euler(0.02 - breath * 0.008, Math.sin(this.time * 0.4) * 0.12 * (1 - walk)))
    for (const [side, sign] of SIDES) this.poseArm(side, sign, chest, { run, walk, breath })
  }

  private poseLeg(side: string, sign: number, pelvis: THREE.Quaternion, { run, walk, stance }: { run: number; walk: number; stance: number }) {
    const part = THREE.MathUtils.euclideanModulo(this.stride + (sign > 0 ? 0 : 0.5), 1)
    const step = footStep(part, stance, this.strideLength(), run)
    const pitch = step.pitch * walk
    // bàn chân lăn quanh gót hoặc ức đang chạm đất nên không trượt
    const pivot = pitch > 0 ? BALL : HEEL
    const ankle = new THREE.Vector3(
      sign * lerp(0.105, lerp(0.075, 0.05, run), walk),
      step.lift * walk + ANKLE * Math.cos(pitch) + pivot * Math.sin(pitch) - HIP_HEIGHT,
      lerp(sign * 0.035, step.z + pivot * (1 - Math.cos(pitch)) + ANKLE * Math.sin(pitch), walk),
    )
    const hip = new THREE.Vector3(sign * 0.11, 0, 0).applyQuaternion(pelvis).add(this.bones.get('hips')!.position)
    const along = ankle.sub(hip)
    const reach = Math.min(along.length(), THIGH + SHIN - 0.002)
    along.normalize()
    const ahead = (THIGH ** 2 - SHIN ** 2 + reach ** 2) / (2 * reach)
    const bend = Math.sqrt(Math.max(0, THIGH ** 2 - ahead ** 2))
    const forward = new THREE.Vector3(sign * 0.1, 0, 1)
    forward.addScaledVector(along, -forward.dot(along)).normalize()
    const knee = along.clone().multiplyScalar(ahead).addScaledVector(forward, bend)
    const thigh = this.aim('thigh', side, sign, pelvis, knee.clone().normalize())
    const shin = this.aim('shin', side, sign, thigh, along.multiplyScalar(reach).sub(knee).normalize())
    this.turn(`foot_${side}`, shin, euler(pitch, sign * lerp(0.16, 0.05, walk)))
  }

  private poseArm(side: string, sign: number, chest: THREE.Quaternion, { run, walk, breath }: { run: number; walk: number; breath: number }) {
    const back = Math.cos(this.stride * Math.PI * 2) * sign * walk
    const swing = 0.02 - back * lerp(0.34, 0.6, run) - 0.12 * run
    const elbow = lerp(0.16 + 0.14 * walk - back * 0.12 * walk, 1.5 - back * 0.25, run)
    const hang = (angle: number, out: number) => new THREE.Vector3(out * sign, -Math.cos(angle), Math.sin(angle))
    const pick = (free: THREE.Vector3, held: number[]) => free.lerp(unit(held, sign), this.hold).normalize().applyQuaternion(chest)
    const upper = pick(hang(swing, 0.17 + breath * 0.006), [0.2, -0.95, 0.02])
    const lower = pick(hang(swing + elbow, lerp(0.02, -0.2, run)), [-0.02, -0.42, 0.9])
    const along = pick(hang(swing + elbow + 0.08, lerp(0, -0.2, run)), [-0.12, -0.2, 0.95])
    const palm = pick(new THREE.Vector3(-sign, 0, -0.25), [-0.75, 0.65, 0])
    const upperarm = this.aim('upperarm', side, sign, chest, upper)
    const rest = handFrame(unit(REST.hand, sign), unit(REST.palm, sign))
    const hand = new THREE.Quaternion().setFromRotationMatrix(handFrame(along, palm).multiply(rest.invert()))
    // cẳng tay xoay theo bàn tay một nửa cho cổ tay khỏi vặn
    const straight = new THREE.Quaternion().setFromUnitVectors(unit(REST.forearm, sign), lower)
    const half = straight.clone().slerp(hand, 0.5)
    const fix = new THREE.Quaternion().setFromUnitVectors(unit(REST.forearm, sign).applyQuaternion(half), lower)
    const forearm = this.turn(`forearm_${side}`, upperarm, fix.multiply(half))
    this.turn(`hand_${side}`, forearm, hand)
  }
}
