import * as THREE from 'three'
import { leanAboveGround } from './cameraRig'
import { loadOptional } from './assets'
import { PARTS, PRO, proParts, wornParts } from './outfit'
import type { Player } from './player'
import { underwater } from './water'

type Clip = 'idle' | 'swim' | 'sprint' | 'surface'

// so với gốc xương head ở dáng nghỉ, nên đổi người cao thấp không phải sửa số
const HEAD_TO_EYE = new THREE.Vector3(0, 0.032, 0.079)
const HEAD_TO_MOUTH = new THREE.Vector3(0, -0.048, 0.129)
const ANKLE_TO_SOLE = 0.189
const UPRIGHT = 0.12
const FLOATING = 0.8 // dừng bơi dưới nước thì thả người nghiêng, không dựng như đứng trên đất
const FADE = 0.35

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const shortestAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

function meshesOf(model: THREE.Object3D) {
  const meshes: THREE.SkinnedMesh[] = []
  model.traverse((node) => (node as THREE.Mesh).isMesh && meshes.push(node as THREE.SkinnedMesh))
  return meshes
}

function prepare(mesh: THREE.Mesh) {
  mesh.frustumCulled = false
  // kính lặn trong suốt mà đổ bóng thì mặt tối thui
  mesh.castShadow = !(mesh.material as THREE.Material).transparent
  mesh.receiveShadow = true
  // tóc là thẻ cắt alpha: nhờ khử răng cưa của khung hình làm mềm mép
  if ((mesh.material as THREE.Material).name === 'toc') (mesh.material as THREE.Material).alphaToCoverage = true
  underwater(mesh.material as THREE.MeshStandardMaterial, { isBody: true, matchSand: true })
}

/** Thân thợ lặn nhìn từ ngoài: mắt luôn nằm đúng chỗ của Player, thân ngả theo hướng bơi */
export class Diver {
  root = new THREE.Group()
  ready = false
  /** mắt, miệng so với hông khi đứng; chiều dài từ mắt tới bàn chân */
  private eye = new THREE.Vector3()
  private lips = new THREE.Vector3()
  private height = 0
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private clip: Clip | null = null
  private heading = 0
  private lean = UPRIGHT
  private bank = 0
  private askedPro = false
  hasLongFins = false

  constructor() {
    this.root.visible = false
    this.root.rotation.order = 'YXZ'
  }

  async load() {
    const gltf = await loadOptional('diver/diver.glb')
    if (!gltf) return
    meshesOf(gltf.scene).forEach(prepare)
    this.measure(gltf.scene)
    this.root.add(gltf.scene)
    this.mixer = new THREE.AnimationMixer(gltf.scene)
    gltf.animations.forEach((clip) => this.actions.set(clip.name, this.mixer!.clipAction(clip)))
    this.ready = true
  }

  /** Lấy mốc mắt, miệng, chiều cao từ xương, lúc chưa chạy clip nào */
  private measure(model: THREE.Object3D) {
    model.updateMatrixWorld(true)
    const head = new THREE.Vector3()
    const ankle = new THREE.Vector3()
    model.getObjectByName('head')?.getWorldPosition(head)
    model.getObjectByName('foot_l')?.getWorldPosition(ankle)
    this.eye.copy(head).add(HEAD_TO_EYE)
    this.lips.copy(head).add(HEAD_TO_MOUTH)
    this.height = this.eye.y - ankle.y + ANKLE_TO_SOLE
  }

  /** Đồ trên người đổi theo các món đang có */
  dress(owned: readonly string[], isTrial: boolean) {
    const worn = wornParts(owned, isTrial)
    const pro = proParts(owned)
    if (pro.size && !this.askedPro) this.loadPro()
    PARTS.forEach((part) => {
      const fancy = pro.has(part) && this.root.getObjectByName(pro.get(part)!)
      const node = this.root.getObjectByName(part)
      if (node) node.visible = worn.has(part) && !fancy
    })
    const names = [...pro.values()]
    this.hasLongFins = names.includes('fins_pro')
    PRO.forEach((id) => {
      const node = this.root.getObjectByName(id)
      if (node) node.visible = names.includes(id)
    })
  }

  /** Đồ xịn chỉ tải khi đã mua. Chưa tải xong, hoặc tải hỏng, thì vẫn mặc đồ thường */
  private async loadPro() {
    this.askedPro = true
    const gltf = await loadOptional('diver/gear-pro.glb')
    const body = meshesOf(this.root).find((mesh) => mesh.isSkinnedMesh)
    if (!gltf || !body) return
    meshesOf(gltf.scene).forEach((mesh) => {
      prepare(mesh)
      mesh.bind(body.skeleton, mesh.bindMatrix)
      body.parent!.add(mesh)
    })
  }

  /** Quay người về đúng hướng nhìn ngay, dùng khi vừa đặt lại vị trí */
  snap(player: Player) {
    this.heading = player.yaw
    this.lean = UPRIGHT
  }

  update(dt: number, player: Player, sprinting: boolean, ground: (x: number, z: number) => number) {
    this.play(this.pickClip(player, sprinting))
    if (this.mixer) {
      this.mixer.timeScale = this.clip === 'swim' ? 0.55 + player.speed * 0.45 : 1
      this.mixer.update(dt)
    }
    this.turn(dt, player)
    this.tilt(dt, player, ground)
    this.root.rotation.set(this.lean, this.heading + Math.PI, this.bank)
    this.root.position.copy(this.eye).applyEuler(this.root.rotation).negate().add(player.position)
    this.root.updateMatrixWorld()
  }

  private pickClip(player: Player, sprinting: boolean): Clip {
    if (player.speed < 0.35) return player.atSurface ? 'surface' : 'idle'
    return sprinting ? 'sprint' : 'swim'
  }

  private play(clip: Clip) {
    const next = this.actions.get(clip)
    if (!next || this.clip === clip) return
    if (this.clip) this.actions.get(this.clip)?.fadeOut(FADE)
    next.reset().fadeIn(this.clip ? FADE : 0).play()
    this.clip = clip
  }

  /** Bơi ngang thì xoay người theo hướng bơi, bơi lùi thì vẫn nhìn về trước */
  private turn(dt: number, { velocity, yaw }: Player) {
    const flat = Math.hypot(velocity.x, velocity.z)
    const travel = Math.atan2(-velocity.x, -velocity.z)
    const follows = flat > 0.25 && Math.abs(shortestAngle(travel - yaw)) < 1.75
    const delta = shortestAngle((follows ? travel : yaw) - this.heading)
    this.heading += delta * damp(5, dt)
    this.bank += (THREE.MathUtils.clamp(-delta, -0.5, 0.5) - this.bank) * damp(4, dt)
  }

  private tilt(dt: number, player: Player, ground: (x: number, z: number) => number) {
    const { position, velocity, speed } = player
    const swimming = THREE.MathUtils.smoothstep(speed, 0.15, 0.7) * this.forwardness(velocity)
    const climb = Math.asin(THREE.MathUtils.clamp(velocity.y / Math.max(speed, 0.01), -1, 1))
    const along = Math.PI / 2 - climb
    const wanted = THREE.MathUtils.lerp(player.atSurface ? UPRIGHT : FLOATING, along, swimming)
    const footX = position.x + Math.sin(this.heading)
    const footZ = position.z + Math.cos(this.heading)
    const floor = Math.max(ground(position.x, position.z), ground(footX, footZ))
    const least = leanAboveGround(position.y - floor, this.height)
    this.lean += (Math.max(wanted, least) - this.lean) * damp(3.5, dt)
  }

  /** 1 khi bơi tới hoặc lên xuống, 0 khi bơi lùi */
  private forwardness({ x, y, z }: THREE.Vector3) {
    const ahead = -Math.sin(this.heading) * x - Math.cos(this.heading) * z
    return ahead < -0.15 && Math.abs(y) < -ahead ? 0 : 1
  }

  mouth(target: THREE.Vector3) {
    return this.root.localToWorld(target.copy(this.lips))
  }
}
