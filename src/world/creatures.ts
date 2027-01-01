import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { loadOptional } from '../engine/assets'
import { underwater } from '../engine/water'
import type { Quality, SpeciesId } from '../game/types'
import { antennaPatch, markAntennae } from './antennae'
import { createContactShadow, FootShadows, SHADOW_GAP } from './contactShadow'
import { CrabMotion, KingCrabMotion, LobsterMotion, StillMotion, type Motion } from './motion'
import { addOutline, findOutlines } from './outline'
import { getState } from '../game/store'
import { createPrey, type Prey, type PreyParams } from './prey'
import type { Site } from './terrain'

const DETAIL_NAME = 'detail'
const LIGHT_NAME = 'light'

interface SpeciesLook {
  file: string
  /** Có `<file>_lod1.glb` cùng xương, cùng clip */
  hasLod: boolean
  /** roomM: khoảng trống quanh con nằm ngoài hang, xem Placement */
  motion: (roomM?: number) => Motion
  /** Ngang và dài của vệt bóng dưới bụng, mét */
  shadow?: [number, number]
  /** Xương cuối của các chân chạm đáy, mỗi chân thêm một vệt bóng nhỏ */
  footBones?: RegExp
}

const LOOKS: Record<SpeciesId, SpeciesLook> = {
  top_shell: { file: 'top_shell', hasLod: false, motion: () => new StillMotion() },
  green_lobster: { file: 'blue_lobster', hasLod: true, motion: (roomM) => new LobsterMotion(0.07, roomM), shadow: [0.26, 0.4] },
  blue_crab: { file: 'blue_crab', hasLod: true, motion: () => new CrabMotion(true), shadow: [0.42, 0.28] },
  ornate_lobster: { file: 'ornate_lobster', hasLod: true, motion: (roomM) => new LobsterMotion(0.8, roomM), shadow: [0.34, 0.6] },
  king_crab: { file: 'king_crab', hasLod: true, motion: () => new KingCrabMotion(), shadow: [0.75, 0.6], footBones: /^leg\dc_/ },
}

/** Ngoài khoảng này dùng bản nhẹ; gần hơn mới thấy gai và hoa văn, mét */
const DETAIL_DISTANCE = 2
/** Xa hơn nữa nước đã nuốt mất */
const DRAW_DISTANCE = 14
/** Vỏ ốc 5 cm: quá mức này chỉ còn chưa tới hai điểm ảnh trên điện thoại */
const SHELL_DISTANCE = 9
/** Xa hơn thì nước mờ, không cần vệt bóng */
const SHADOW_DISTANCE = 7
/** Bóng nắng vẽ lại cả con một lần nữa nên chỉ dành cho con ở gần */
const SUN_SHADOW_DISTANCE = 5
/** Đáy thuộc rạn đá nhiều hơn ngần này thì không vùi cát được */
const SAND_LIMIT = 0.35
/** King crab dang chân rộng: nghiêng theo mặt đáy dưới các bàn chân, không theo một điểm dưới bụng, mét */
const STANCE = 0.35
const STANCE_SHIFT = 0.06

const UP = new THREE.Vector3(0, 1, 0)
const slope = new THREE.Vector3()
const tilt = new THREE.Quaternion()

/** Ghi độ dốc trung bình dưới các bàn chân vào target, trả về khoảng phải nâng hay hạ thân */
function standOnFeet(ground: Site, x: number, z: number, target: THREE.Vector3) {
  const right = ground.height(x + STANCE, z)
  const left = ground.height(x - STANCE, z)
  const front = ground.height(x, z + STANCE)
  const back = ground.height(x, z - STANCE)
  target.set(left - right, STANCE * 2, back - front).normalize()
  const shift = (right + left + front + back) / 4 - ground.height(x, z)
  return THREE.MathUtils.clamp(shift, -STANCE_SHIFT, STANCE_SHIFT)
}

/** Phần hình mà lõi Rust tính xương và vẽ thay */
export interface Rig {
  object: THREE.Object3D
  /** Các nhánh có xương và lưới, đã rời khỏi object */
  body: THREE.Object3D[]
  clips: THREE.AnimationClip[]
  /** Giờ của clip đang phát, giây */
  time: number
  feetBones: THREE.Object3D[]
  /** Số thứ tự clip và nhịp phát lúc này */
  pace: () => { clip: number; speed: number }
}

/** Một con vật: luật ở prey, cử động ở motion, lớp này chỉ dựng hình */
export class Creature {
  species: SpeciesId
  prey: Prey
  weightKg: number
  object: THREE.Object3D
  /** Vừa bắt đầu hất cát ở khung này */
  kicksSand = false
  private kicking = false
  private motion: Motion
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private current = ''
  private detail: THREE.Object3D | undefined
  private light: THREE.Object3D | undefined
  private size: number
  private shadow: THREE.Object3D | undefined
  private outlines: THREE.Object3D[]
  private casters: THREE.Object3D[] = []
  private feet: FootShadows | undefined
  /** Các nhánh đã giao cho lõi Rust */
  private given: THREE.Object3D[] = []

  constructor(species: SpeciesId, prey: Prey, weightKg: number, object: THREE.Object3D, clips: THREE.AnimationClip[], roomM?: number) {
    this.species = species
    this.prey = prey
    this.weightKg = weightKg
    this.object = object
    this.size = object.scale.x
    const { motion, shadow, footBones } = LOOKS[species]
    this.outlines = findOutlines(object)
    this.motion = motion(roomM)
    if (shadow) this.shadow = createContactShadow(shadow, footBones !== undefined)
    if (this.shadow) object.add(this.shadow)
    const skin = footBones && findSkin(object)
    if (skin) this.feet = new FootShadows(skin, footBones)
    if (this.feet) object.add(this.feet.mesh)
    this.light = object.getObjectByName(LIGHT_NAME)
    this.detail = this.light && object.getObjectByName(DETAIL_NAME)
    object.traverse((node) => node.castShadow && this.casters.push(node))
    if (clips.length === 0) return
    this.mixer = new THREE.AnimationMixer(object)
    clips.forEach((clip) => this.actions.set(clip.name, this.mixer!.clipAction(clip)))
    this.play('idle')
    this.mixer.setTime(Math.random() * 3)
  }

  /** Đổi cách tính cử động, lõi Rust dùng; gọi trước lần update đầu */
  replaceMotion(replace: (motion: Motion) => Motion) {
    this.motion = replace(this.motion)
  }

  /** Giao hình cho lõi Rust ở thế gốc. null: con không có xương, three.js vẽ như cũ */
  giveRig(): Rig | null {
    const { object, mixer, actions } = this
    if (!mixer) return null
    const { time } = actions.get(this.current)!
    mixer.stopAllAction()
    // vệt bóng dưới bụng và dưới chân ở lại
    this.given = object.children.filter((child) => child !== this.shadow && child !== this.feet?.mesh)
    object.remove(...this.given)
    const names = [...actions.keys()]
    const clips = [...actions.values()].map((action) => action.getClip())
    const pace = () => ({ clip: names.indexOf(this.current), speed: mixer.timeScale })
    return { object, body: this.given, clips, time, feetBones: this.feet?.bones ?? [], pace }
  }

  takeRigBack() {
    if (this.given.length === 0) return
    this.object.add(...this.given)
    this.given = []
    this.actions.get(this.current)?.play()
  }

  /** Loài thiếu clip nào thì đứng yên bằng idle */
  private play(name: string) {
    const clip = this.actions.has(name) ? name : 'idle'
    const next = this.actions.get(clip)
    if (!next || this.current === clip) return
    if (this.given.length > 0) {
      this.current = clip
      return
    }
    this.actions.get(this.current)?.fadeOut(0.2)
    next.reset().fadeIn(this.current === '' ? 0 : 0.2).play()
    this.current = clip
  }

  get visible() {
    return this.prey.state !== 'hidden' && this.prey.state !== 'caught'
  }

  /** ground là mặt đáy đang vẽ, không phải công thức địa hình gốc */
  update(dt: number, ground: Site, player: THREE.Vector3) {
    const { prey, object } = this
    const pose = this.motion.update(prey, { hunter: player, isSand: (x, z) => ground.mask(x, z) < SAND_LIMIT }, dt)
    const distance = Math.hypot(pose.position.x - player.x, pose.position.z - player.z)
    const shown = this.visible || (prey.state === 'hidden' && this.motion.drawWhenHidden)
    object.visible = shown && distance < (this.species === 'top_shell' ? SHELL_DISTANCE : DRAW_DISTANCE)
    this.kicksSand = object.visible && pose.kicksSand && !this.kicking
    this.kicking = pose.kicksSand
    if (!object.visible) return
    this.play(pose.clip)
    if (this.mixer) {
      this.mixer.timeScale = pose.timeScale
      if (this.given.length === 0) this.mixer.update(dt)
    }
    if (this.shadow) this.shadow.visible = prey.state !== 'grabbed' && pose.clip !== 'buried' && distance < SHADOW_DISTANCE
    // chỉ con còn bắt được mới có viền, màn đầu chưa đi săn nên không; ghẹ vùi cát thì viền phần còn ló ra
    const outlined = this.visible && prey.state !== 'grabbed' && getState().phase !== 'title'
    this.outlines.forEach((outline) => (outline.visible = outlined))
    this.casters.forEach((mesh) => (mesh.castShadow = distance < SUN_SHADOW_DISTANCE))
    this.pickDetail(prey.state === 'grabbed' || distance < DETAIL_DISTANCE)
    if (this.feet) this.feet.mesh.visible = prey.state !== 'grabbed' && distance < SHADOW_DISTANCE
    // con đang trên tay do Hunt đặt chỗ
    if (prey.state === 'grabbed') return
    const { x, y, z } = pose.position
    object.position.set(x, Math.max(y, ground.height(x, z)), z)
    ground.normal(x, z, slope)
    if (this.feet) this.settle(standOnFeet(ground, x, z, slope))
    // nằm theo độ dốc đáy
    object.quaternion.setFromAxisAngle(UP, pose.yaw).premultiply(tilt.setFromUnitVectors(UP, slope))
    object.scale.x = pose.mirror ? -this.size : this.size
    if (this.feet?.mesh.visible) this.feet.update(object, ground)
  }

  /** Hạ thân xuống gò đá thì vệt dưới bụng phải ở lại trên mặt đá */
  private settle(shift: number) {
    this.object.position.y += shift
    if (this.shadow) this.shadow.position.y = (SHADOW_GAP - Math.min(shift, 0)) / this.size
  }

  private pickDetail(near: boolean) {
    if (!this.detail || !this.light) return
    this.detail.visible = near
    this.light.visible = !near
  }
}

export interface Placement {
  x: number
  z: number
  yaw: number
  /** Khoảng trống quanh con được rải ngoài hang, mét. Không có là chỗ đặt tay, như trong hang */
  roomM?: number
}

const CLUSTER = { shells: 10, radius: 0.25, scale: 1.5, sink: 0.006, detailDistance: 2 }

/** Một ổ ốc hương nằm rải trên cát, xa thì dùng vỏ ít tam giác */
function createShellCluster(root: THREE.Object3D) {
  const cluster = new THREE.Group()
  const matrices = Array.from({ length: CLUSTER.shells }, () => {
    const angle = Math.random() * Math.PI * 2
    const away = Math.sqrt(Math.random()) * CLUSTER.radius
    const size = CLUSTER.scale * (0.8 + Math.random() * 0.28)
    const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.3))
    return new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(angle) * away, -CLUSTER.sink, Math.sin(angle) * away), spin, new THREE.Vector3(size, size, size))
  })
  const lod = new THREE.LOD()
  ;['top_shell', 'top_shell_lod1'].forEach((name, level) => {
    const source = root.getObjectByName(name) as THREE.Mesh
    const mesh = new THREE.InstancedMesh(source.geometry, source.material, matrices.length)
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.receiveShadow = true
    addOutline(mesh)
    lod.addLevel(mesh, level * CLUSTER.detailDistance)
  })
  cluster.add(lod)
  return cluster
}

/** Lệch về con nhỏ */
function rollWeight(min: number, max: number) {
  return Math.round((min + (max - min) * Math.random() ** 2) * 100) / 100
}

function prepareMaterial(mesh: THREE.Mesh, species: SpeciesId) {
  const material = mesh.material as THREE.MeshStandardMaterial
  if (species !== 'green_lobster' && species !== 'ornate_lobster') return underwater(material)
  markAntennae(mesh as THREE.SkinnedMesh)
  return underwater(material, { key: 'antennae', patch: antennaPatch })
}

const findSkin = (root: THREE.Object3D) => root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh | undefined

/** Gắn lưới nhẹ vào đúng bộ xương của bản đầy đủ: một lần tính cử động dùng cho cả hai */
function attachLight(root: THREE.Object3D, lightRoot: THREE.Object3D) {
  const detail = findSkin(root)
  const light = findSkin(lightRoot)
  if (!detail || !light) return
  const bones = light.skeleton.bones.map(({ name }) => root.getObjectByName(name) as THREE.Bone)
  if (bones.some((bone) => !bone)) return console.warn('Bản nhẹ khác xương, bỏ qua')
  detail.name = DETAIL_NAME
  light.name = LIGHT_NAME
  detail.parent!.add(light)
  light.bind(new THREE.Skeleton(bones, light.skeleton.boneInverses), light.bindMatrix)
  light.visible = false
}

/** Con ở sau lưng thì khỏi vẽ. Chân và râu duỗi ra khi cử động nên khối bao phải rộng hơn lúc đứng yên */
function addViewMargin(mesh: THREE.Mesh) {
  if (!(mesh instanceof THREE.SkinnedMesh)) return
  mesh.computeBoundingSphere()
  mesh.boundingSphere!.radius *= 1.6
}

async function loadSpecies(species: SpeciesId, quality: Quality) {
  const { file, hasLod } = LOOKS[species]
  const light = hasLod ? await loadOptional(`creatures/${file}_lod1.glb`) : null
  if (light && quality === 'low') return light
  const full = await loadOptional(`creatures/${file}.glb`)
  if (full && light) attachLight(full.scene, light.scene)
  return full
}

export async function createCreatures(
  species: SpeciesId,
  params: PreyParams & { kgMin: number; kgMax: number },
  places: Placement[],
  height: (x: number, z: number) => number,
  quality: Quality,
  /** con đầu tiên nặng ít nhất chừng này, cho hợp đồng đòi con to */
  firstMinKg = 0,
) {
  const gltf = await loadSpecies(species, quality)
  if (!gltf) return []
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    addViewMargin(mesh)
    prepareMaterial(mesh, species)
  })
  // ổ ốc tự gắn viền vì vẽ nhiều vỏ một lượt
  const light = gltf.scene.getObjectByName(LIGHT_NAME) as THREE.SkinnedMesh | undefined
  if (species !== 'top_shell') gltf.scene.getObjectsByProperty('isMesh', true).forEach((mesh) => addOutline(mesh as THREE.Mesh, light))
  return places.map(({ x, z, yaw, roomM }, i) => {
    const weight = rollWeight(i === 0 ? Math.max(params.kgMin, firstMinKg) : params.kgMin, params.kgMax)
    const object = species === 'top_shell' ? createShellCluster(gltf.scene) : cloneSkinned(gltf.scene)
    const middle = (params.kgMin + params.kgMax) / 2
    object.scale.setScalar(Math.cbrt(weight / middle))
    const prey = createPrey(params, { x, y: height(x, z), z }, yaw)
    return new Creature(species, prey, weight, object, gltf.animations, roomM)
  })
}
