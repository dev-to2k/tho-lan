import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { underwater } from '../../engine/water'
import { getDay, type DayPart } from '../../game/day'
import type { Quality } from '../../game/types'
import { createContactShadow } from '../contactShadow'
import { createPace, isInView, watchThrough } from './eye'
import { findPath } from './findPath'
import { groundHeight, isBlocked } from './ground'
import { loadNpc, type Npc } from './npc'
import routes from './villagerRoutes.json'
import data from './villagers.json'

type Act = 'stand' | 'talk' | 'work' | 'pick' | 'mend' | 'sit' | 'tell' | 'play' | 'sleep'
type Hold = 'none' | 'basket' | 'pole' | 'bag' | 'kite' | 'ball' | 'lamp' | 'baby'
type Shape = 'limb' | 'head' | 'hat' | 'basket'

interface Stop {
  at: number[]
  stay?: number
  do?: Act
  look?: number[]
  hold?: Hold
  run?: boolean
}

interface Route extends Partial<Record<DayPart, Stop[]>> {
  shirt: string
  pants: string
  hat: boolean
}

/** Dáng người gốc, tên theo phòng thiết kế */
const BODIES = {
  dan_ong: { size: 1, speed: 1.25, hunch: 0, hair: '#17120f', isLong: false },
  phu_nu: { size: 0.94, speed: 1.15, hunch: 0, hair: '#14100e', isLong: true },
  ong_gia: { size: 0.95, speed: 0.85, hunch: 0.13, hair: '#a9a59c', isLong: true },
  ba_gia: { size: 0.88, speed: 0.75, hunch: 0.2, hair: '#b4b0a8', isLong: true },
  tre_em: { size: 0.68, speed: 1.35, hunch: 0, hair: '#1b1411', isLong: false },
}
const RUN = 2.6
const SKINS = ['#a8714c', '#8f5d3e', '#b98158']
const TALK_RANGE = 3
const TALK_SEC = 4

// Khớp xương của người cao 1,65 m, tính từ mặt đất
const HIP = 0.86
const THIGH = 0.41
const SHIN = 0.4
const UPPER_ARM = 0.27
const FOREARM = 0.3

const { clamp, lerp, smoothstep } = THREE.MathUtils
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const UP = vec(0, 1, 0)

interface Person extends Route {
  id: string
  body: keyof typeof BODIES
  line: string
}

/** Ai có đường đi trong villagerRoutes.json thì có mặt trên bến. */
const PEOPLE = Object.entries(routes.people as Record<string, Route>).map(([id, route]) => {
  const { body, line } = data.villagers.find((villager) => villager.id === id)!
  return { ...route, id, line, body: body as Person['body'] }
})

/** Người sẽ có model public/assets/npc/<id>.glb. Thiếu file thì giữ khối tạm. Có thêm file thì thêm tên vào đây. */
const MODELLED = ['v_muaCa', 'v_ganhCa', 'v_caPhe', 'v_gacCan', 'v_vaLuoi1', 'v_khach1', 'v_noiTro', 'v_phoiCa', 'v_be1', 'v_be2', 'v_cheoThung', 'v_boiVac', 'v_ruaThuyen', 'v_thoMoc']
/** Tốc độ đi thật của từng clip, m/s */
const CLIP_SPEED: Record<string, number> = { walk: 1.3, run: 3, carry: 1, yoke: 1 }
const CLIPS: Partial<Record<Act, string[]>> = {
  talk: ['talk'],
  work: ['pour', 'dry', 'scrub'],
  pick: ['scrub', 'dry'],
  mend: ['mend'],
  sit: ['sit'],
  tell: ['sit'],
  play: ['play', 'sit'],
}
const LOADS: Partial<Record<Hold, string>> = { basket: 'ro_ca', pole: 'don_ganh' }

/** Clip hợp với việc đang làm, trả về null là model chưa có dáng đó, cứ dùng khối. */
function pickClip(npc: Npc, act: Act, hold: Hold, isMoving: boolean, isRunning: boolean) {
  if (hold === 'baby' || act === 'sleep') return null
  const moving = [hold === 'pole' && 'yoke', hold === 'basket' && 'carry', isRunning && 'run', 'walk']
  const staying = [act === 'stand' && hold === 'basket' && 'hold', ...(CLIPS[act] ?? []), 'stand']
  return (isMoving ? moving : staying).find((name) => name && npc.has(name)) || null
}

// --- Khối tạm cho người chưa có model ---

const SHAPES: Record<Shape, (around: number) => THREE.BufferGeometry> = {
  // khúc tròn hai đầu, cao 1 rộng 1, kéo giãn thành tay, chân, thân, đòn gánh
  limb: (around) => new THREE.CapsuleGeometry(0.5, 3, 2, around).scale(1, 0.25, 1),
  head: () => mergeGeometries([new THREE.SphereGeometry(0.5, 10, 7), new THREE.ConeGeometry(0.1, 0.24, 4).rotateX(-0.35).translate(0, -0.04, 0.5)]),
  hat: () => new THREE.ConeGeometry(0.5, 1, 14),
  basket: () => new THREE.CylinderGeometry(0.5, 0.36, 1, 10),
}

interface Part {
  shape: Shape
  matrix: THREE.Matrix4
  color: THREE.Color
}

interface Pose {
  act: Act
  speed: number
  hip: THREE.Vector3
  neck: THREE.Vector3
  headYaw: number
  /** trái rồi phải, trái là +X */
  hands: THREE.Vector3[]
  feet: THREE.Vector3[]
}

/** Khuỷu hoặc gối nằm giữa hai khớp, gập về phía toward. Với không tới thì kéo end lại. */
function joint(start: THREE.Vector3, end: THREE.Vector3, first: number, second: number, toward: THREE.Vector3) {
  const along = end.clone().sub(start)
  const reach = clamp(along.length(), 0.15, first + second - 0.002)
  along.normalize()
  end.copy(start).addScaledVector(along, reach)
  const ahead = clamp((first ** 2 - second ** 2 + reach ** 2) / (2 * reach), -first, first)
  const bend = toward.addScaledVector(along, -toward.dot(along)).normalize()
  return start.clone().addScaledVector(along, ahead).addScaledVector(bend, Math.sqrt(first ** 2 - ahead ** 2))
}

const palette = new Map<string, THREE.Color>()
function paletteColor(color: string) {
  const known = palette.get(color) ?? new THREE.Color(color)
  palette.set(color, known)
  return known
}

/** Danh sách khối của một người, tính lại khi người đó cử động. */
class Body {
  parts: Part[] = []
  private root = new THREE.Matrix4()

  begin(root: THREE.Matrix4) {
    this.parts = []
    this.root.copy(root)
  }

  put(shape: Shape, at: THREE.Vector3, size: THREE.Vector3, color: string, turn = new THREE.Quaternion()) {
    const matrix = new THREE.Matrix4().compose(at, turn, size).premultiply(this.root)
    this.parts.push({ shape, matrix, color: paletteColor(color) })
  }

  /** Khúc nối hai khớp */
  link(a: THREE.Vector3, b: THREE.Vector3, wide: number, deep: number, color: string) {
    const along = b.clone().sub(a)
    const length = along.length()
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, along.normalize())
    this.put('limb', a.clone().lerp(b, 0.5), vec(wide, length + Math.min(wide, deep) * 0.7, deep), color, turn)
  }
}

function drawPerson(body: Body, { body: kind, shirt, pants, hat }: Person, skin: string, pose: Pose) {
  const { hip, neck, hands, feet, headYaw } = pose
  const { hair, isLong } = BODIES[kind]
  const spine = neck.clone().sub(hip).normalize()
  const onSpine = (from: THREE.Vector3, up: number) => from.clone().addScaledVector(spine, up)
  body.link(onSpine(hip, 0.04), onSpine(neck, -0.07), 0.35, 0.21, shirt)
  body.link(onSpine(hip, -0.05), onSpine(hip, 0.12), 0.31, 0.22, pants)
  body.link(onSpine(neck, -0.06), onSpine(neck, 0.1), 0.1, 0.1, skin)
  for (const side of [0, 1]) {
    const sign = side === 0 ? 1 : -1
    const shoulder = onSpine(neck, -0.1).add(vec(sign * 0.175, 0, 0))
    const elbow = joint(shoulder, hands[side], UPPER_ARM, FOREARM, vec(sign * 0.35, -0.3, -1))
    body.link(shoulder, elbow, 0.105, 0.105, shirt)
    body.link(elbow, hands[side], 0.075, 0.075, skin)
    const top = hip.clone().add(vec(sign * 0.085, -0.02, 0))
    const ankle = feet[side].clone().add(vec(0, 0.07, 0))
    const knee = joint(top, ankle, THIGH, SHIN, vec(sign * 0.12, 0.15, 1))
    body.link(top, knee, 0.16, 0.165, pants)
    body.link(knee, ankle, 0.105, 0.115, isLong ? pants : skin)
    body.link(ankle.clone().add(vec(0, -0.035, -0.04)), ankle.clone().add(vec(sign * 0.02, -0.04, 0.13)), 0.085, 0.06, skin)
  }
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, spine).slerp(new THREE.Quaternion(), pose.act === 'sleep' ? 0 : 0.6)
  turn.multiply(new THREE.Quaternion().setFromAxisAngle(UP, headYaw))
  const middle = onSpine(neck, 0.18).add(vec(0, 0, 0.015))
  const big = kind === 'tre_em' ? 1.25 : 1
  const onHead = (x: number, y: number, z: number) => vec(x, y, z).multiplyScalar(big).applyQuaternion(turn).add(middle)
  const isWoman = kind === 'phu_nu' || kind === 'ba_gia'
  body.put('head', middle, vec(0.19, 0.25, 0.215).multiplyScalar(big), skin, turn)
  // tóc là cái đầu thứ hai úp ra sau, mũi của nó thành búi tóc
  const back = turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI))
  body.put('head', onHead(0, isWoman ? 0.014 : 0.03, -0.024), vec(0.208, isWoman ? 0.27 : 0.225, 0.215).multiplyScalar(big), hair, back)
  if (hat) body.put('hat', onHead(0, 0.15, -0.01), vec(0.5, 0.18, 0.5), '#d9c692', turn)
}

const UPSIDE_DOWN = new THREE.Quaternion(1, 0, 0, 0)
const STRAW = '#a67c45'
const WOOD = '#6f5233'
const CATCH = '#9fb0b8'

function drawBasket(body: Body, bottom: THREE.Vector3, width: number) {
  body.put('basket', bottom.clone().add(vec(0, width * 0.28, 0)), vec(width, width * 0.56, width), STRAW)
  body.put('limb', bottom.clone().add(vec(0, width * 0.55, 0)), vec(width * 0.82, width * 0.28, width * 0.82), CATCH)
}

/** Hai rổ trên đòn gánh, vai phải */
function drawPole(body: Body, shoulderY: number, down: number, beat: number) {
  const rest = lerp(shoulderY, 0.62, down)
  body.link(vec(-0.17, rest, -0.72), vec(-0.17, rest, 0.78), 0.045, 0.045, WOOD)
  for (const z of [-0.68, 0.74]) {
    const bottom = vec(-0.17, lerp(0.3 + beat * 0.03, 0, down), z)
    body.link(bottom.clone().add(vec(0, 0.2, 0)), vec(-0.17, rest, z), 0.022, 0.022, STRAW)
    drawBasket(body, bottom, 0.44)
  }
}

/** Đồ cầm theo. down: 0 là trên tay, 1 là đã đặt xuống đất. */
function drawLoad(body: Body, hold: Hold, { hands, neck }: Pose, down: number, beat: number, time: number) {
  const [left, right] = hands
  if (hold === 'basket') drawBasket(body, left.clone().lerp(right, 0.5).add(vec(0, -0.12, 0.05)).lerp(vec(0, 0, 0.5), down), 0.4)
  if (hold === 'pole') drawPole(body, neck.y - 0.06, down, beat)
  if (hold === 'bag') body.put('limb', neck.clone().add(vec(0, -0.26, -0.2)), vec(0.32, 0.4, 0.2), '#b5443a')
  if (hold === 'ball') body.put('head', vec(0.05, 0.16 + Math.abs(beat) * 0.12, 0.55), vec(0.3, 0.3, 0.3), '#e9e4d6')
  if (hold === 'lamp') body.put('limb', right.clone().add(vec(0, -0.1, 0.02)), vec(0.1, 0.18, 0.1), '#fff0b8')
  if (hold === 'baby') {
    body.put('limb', neck.clone().add(vec(0.02, -0.27, 0.2)), vec(0.24, 0.4, 0.24), '#e3b7a0')
    body.put('head', neck.clone().add(vec(0.03, -0.05, 0.2)), vec(0.16, 0.17, 0.16), SKINS[2])
  }
  if (hold === 'kite') {
    const kite = vec(Math.sin(time * 0.9) * 1.1, 7 + Math.sin(time * 1.3) * 0.4, -5.5)
    body.link(right, kite, 0.012, 0.012, '#efe9da')
    body.put('limb', kite, vec(1.1, 1.5, 0.05), '#d8452f', new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, 0, Math.sin(time * 0.9) * 0.3)))
    body.link(kite.clone().add(vec(0, -0.6, -0.5)), kite.clone().add(vec(Math.sin(time * 3) * 0.4, -1.9, -1.4)), 0.07, 0.03, '#f1c243')
  }
}

/** Ghế đẩu, bàn thấp, tấm lưới. */
function drawFurniture(body: Body, act: Act) {
  if (act === 'sleep') return body.put('limb', vec(0, 0.03, -0.15), vec(1.3, 0.34, 2), '#4f7d78')
  body.put('basket', vec(0, 0.16, -0.02), vec(0.32, 0.32, 0.32), WOOD, UPSIDE_DOWN)
  if (act === 'mend') body.link(vec(-0.34, 0.2, 0.52), vec(0.34, 0.24, 0.52), 0.42, 0.55, '#4f7d78')
  if (act === 'play') body.put('basket', vec(0, 0.2, 0.72), vec(0.5, 0.4, 0.5), WOOD, UPSIDE_DOWN)
}

// --- Dáng ---

/** Chỗ đặt hai tay theo việc đang làm, trái rồi phải. */
function handTargets(act: Act, hold: Hold, isStaying: boolean, time: number) {
  const beat = Math.sin(time * 2.2)
  const pair = (x: number, y: number, z: number) => [vec(x, y, z), vec(-x, y, z)]
  if (hold === 'baby') return [vec(-0.06, 1, 0.3), vec(0.06, 1.1, 0.32)]
  if (hold === 'pole' && !isStaying) return [vec(0.24, 0.84, 0.05), vec(-0.19, 1.27, 0.34)]
  if (hold === 'basket' && (!isStaying || act === 'stand')) return pair(0.19, 0.98, 0.32)
  if (hold === 'kite') return [vec(0.22, 1, 0.25), vec(-0.2, 1.5, 0.12)]
  // nói chuyện thì lâu lâu đưa một tay lên
  const wave = smoothstep(Math.sin(time * 0.7), 0.1, 0.7)
  const hands: Record<Act, THREE.Vector3[]> = {
    stand: pair(0.24, 0.82, 0.05),
    talk: [vec(0.24, 0.82, 0.05), vec(-0.24 + wave * 0.06, 0.82 + wave * (0.3 + beat * 0.05), 0.05 + wave * 0.27)],
    work: [vec(0.16, 0.92 + beat * 0.05, 0.5), vec(-0.16, 0.92 - beat * 0.05, 0.48 + beat * 0.06)],
    pick: [vec(0.14, 0.32, 0.5), vec(-0.13 + beat * 0.07, 0.24 + Math.abs(beat) * 0.06, 0.52)],
    mend: [vec(0.13, 0.58, 0.38), vec(-0.12 - beat * 0.08, 0.62 + beat * 0.07, 0.4)],
    sit: pair(0.13, 0.5, 0.33),
    tell: [vec(0.13, 0.5, 0.33), vec(-0.14 - wave * 0.1, 0.5 + wave * 0.42, 0.33 + wave * 0.22)],
    play: [vec(0.13, 0.5, 0.33), vec(-0.1, 0.48 + wave * 0.06, 0.33 + wave * 0.25)],
    sleep: pair(0.07, 0.42, -0.2),
  }
  return hands[act]
}

const LEAN: Partial<Record<Act, number>> = { work: 0.24, pick: 0.85, mend: 0.15, sit: 0.05, tell: -0.02, play: 0.2, sleep: -1.3 }
/** Độ cao hông khi ngồi hoặc nằm. Không có ở đây là đang đứng. */
const SEAT: Partial<Record<Act, number>> = { mend: 0.42, sit: 0.42, tell: 0.42, play: 0.42, sleep: 0.26 }
const FEET_AHEAD: Partial<Record<Act, number>> = { sleep: 0.72, pick: 0.02 }

/** Bàn chân theo nhịp bước: chạm đất thì lùi đúng bằng tốc độ đi nên không trượt. */
function footAt(part: number, length: number) {
  const stance = 0.6
  const front = length * stance * 0.45
  if (part < stance) return vec(0, smoothstep(part, 0.42, stance) * 0.05, front - part * length)
  const t = (part - stance) / (1 - stance)
  return vec(0, 0.05 * (1 - t) + Math.sin(Math.PI * t) * 0.09, lerp(front - length * stance, front, smoothstep(t, 0, 1)))
}

// --- Đi đứng ---

type Beat = Parameters<Npc['pose']>[0]

class Villager {
  position = vec(0, 0, 0)
  body = new Body()
  person: Person
  /** có bóng nắng hay chỉ có vệt tối dưới chân */
  hasShadow = false
  private pace = createPace()
  hasSpoken = false
  /** hết việc trong buổi này, khuất mắt Bảy là về */
  isLeaving = false
  npc: Npc | null = null
  /** các điểm rẽ để tới chỗ làm của buổi mới */
  private detour: number[][] = []
  private yaw = 0
  private speed = 0
  private stride = 0
  private index: number
  private wait: number
  private down = 0
  private patience = 0
  private pose: Pose = { act: 'stand', speed: 0, hip: vec(0, HIP, 0), neck: vec(0, 1.37, 0), headYaw: 0, hands: [vec(0.24, 0.8, 0), vec(-0.24, 0.8, 0)], feet: [] }
  private route: Stop[]
  private seed: number

  constructor(person: Person, route: Stop[], seed: number) {
    this.person = person
    this.route = route
    this.seed = seed
    this.index = 0
    this.wait = 0
    this.moveTo(route)
  }

  /** Có mặt ngay ở chỗ làm */
  moveTo(route: Stop[]) {
    this.route = route
    this.index = route.findIndex(({ stay }) => stay)
    this.detour = []
    this.isLeaving = false
    this.speed = 0
    const { at, stay = 0, look = at } = this.stop
    this.position.set(at[0], groundHeight(at[0], at[1]), at[1])
    this.yaw = Math.atan2(look[0] - at[0], look[1] - at[1])
    this.wait = stay * 0.6
  }

  /** Đi bộ tới chỗ làm mới, hết đường thì có mặt luôn. */
  walkTo(route: Stop[]) {
    const index = route.findIndex(({ stay }) => stay)
    const path = findPath([this.position.x, this.position.z], route[index].at)
    if (!path) return this.moveTo(route)
    this.route = route
    this.index = index
    this.detour = path
    this.isLeaving = false
    this.wait = 0
  }

  private get stop() {
    return this.route[this.index]
  }

  /** Đồ đang cầm lúc rời một điểm: lần đổi gần nhất trên vòng đi. */
  private holdAfter(index: number): Hold {
    const count = this.route.length
    for (let back = 0; back < count; back++) {
      const { hold } = this.route[(index - back + count) % count]
      if (hold) return hold
    }
    return 'none'
  }

  /** Đồ trên tay lúc đang đi tới điểm hiện tại */
  private get carried() {
    return this.holdAfter((this.index - 1 + this.route.length) % this.route.length)
  }

  get isSeen() {
    return this.pace.isSeen
  }

  /** Đi đứng thì khung nào cũng tính, dáng người chỉ tính khi tới nhịp. */
  update(dt: number, time: number, visitor: THREE.Vector3, crowd: Villager[]) {
    if (this.wait > 0) this.rest(dt)
    else this.walk(dt, visitor, crowd)
    const y = groundHeight(this.position.x, this.position.z)
    this.position.y += (y - this.position.y) * damp(12, dt)
    const beat = this.pace.next(this.position, dt)
    if (this.npc) this.npc.root.visible = this.isSeen
    if (!beat) return
    this.hasShadow = beat.isNear
    this.animate(beat, time + this.seed * 1.7, visitor, this.wait > 0)
  }

  private rest(dt: number) {
    const { look, at, stay = 0 } = this.stop
    this.speed = 0
    if (look) this.turnTo(look[0] - at[0], look[1] - at[1], dt)
    this.wait -= dt
    if (this.wait > 0) return
    if (this.route.length === 1) this.wait = stay
    else this.index = (this.index + 1) % this.route.length
  }

  private turnTo(x: number, z: number, dt: number) {
    this.yaw += shortest(Math.atan2(x, z) - this.yaw) * damp(6, dt)
  }

  private walk(dt: number, visitor: THREE.Vector3, crowd: Villager[]) {
    const { stay = 0 } = this.stop
    const at = this.detour[0] ?? this.stop.at
    const toGo = vec(at[0] - this.position.x, 0, at[1] - this.position.z)
    const left = toGo.length()
    if (left < 0.06 + this.speed * dt) {
      this.position.x = at[0]
      this.position.z = at[1]
      if (this.detour.length) this.detour.shift()
      else if (stay) this.wait = stay
      else this.index = (this.index + 1) % this.route.length
      return
    }
    toGo.divideScalar(left)
    const gap = aheadGap(this.position, toGo, visitor)
    const isCrowded = gap < 1.5 || crowd.some((other) => other !== this && aheadGap(this.position, toGo, other.position) < 1)
    // Bảy đứng chắn thì dừng, chờ một lát mới lách qua
    this.patience = gap < 1.1 ? this.patience + dt : 0
    const isStopped = gap < 1.1 && this.patience < 1.5
    const wanted = this.stop.run ? RUN : BODIES[this.person.body].speed
    this.speed += ((isStopped ? 0 : wanted) - this.speed) * damp(5, dt)
    const pace = Math.min(this.speed * dt, left)
    // lách qua bên phải, hết chỗ thì cứ đi thẳng
    const aside = isCrowded ? pace * 0.9 : 0
    const move = vec(toGo.x * pace - toGo.z * aside, 0, toGo.z * pace + toGo.x * aside)
    if (!canStep(this.position, move)) move.copy(toGo).multiplyScalar(gap < 0.6 ? 0 : pace)
    this.position.add(move)
    this.stride += move.length() / this.strideLength()
    this.turnTo(toGo.x, toGo.z, dt)
  }

  private strideLength() {
    return (0.62 + 0.5 * this.speed) * BODIES[this.person.body].size
  }

  private animate(beat: Beat, time: number, visitor: THREE.Vector3, isStaying: boolean) {
    const { dt } = beat
    const { size, hunch } = BODIES[this.person.body]
    const act: Act = (isStaying && this.stop.do) || 'stand'
    // vừa tới chỗ thì đồ cũ còn đó, đang đứng chờ nhận đồ thì đã thấy đồ
    const hold = isStaying && this.carried === 'none' ? this.holdAfter(this.index) : this.carried
    const isDown = isStaying && (act !== 'stand' || hold === 'pole')
    this.down += (Number(isDown) - this.down) * damp(4, dt)

    const { hip, neck, hands } = this.pose
    const ease = damp(6, dt)
    const walking = clamp(this.speed / 0.5, 0, 1)
    const bounce = Math.cos(this.stride * Math.PI * 4)
    const lean = hunch + (LEAN[act] ?? 0) + this.speed * 0.035
    const seat = SEAT[act]
    hip.lerp(vec(0, (seat ?? HIP - 0.015 - (act === 'pick' ? 0.14 : 0)) - walking * (0.03 + bounce * 0.015), lean > 0.2 && !seat ? -lean * 0.3 : 0), ease)
    neck.lerp(vec(0, hip.y + Math.cos(lean) * 0.52 + Math.sin(time * 1.6) * 0.006, hip.z + Math.sin(lean) * 0.52), ease)
    const isSwinging = !isStaying && hold !== 'basket' && hold !== 'baby' && hold !== 'pole'
    handTargets(act, hold, isStaying, time).forEach((target, side) => {
      if (isSwinging) target.z -= Math.cos(this.stride * Math.PI * 2) * (side === 0 ? 1 : -1) * 0.2 * walking
      hands[side].lerp(target, isSwinging ? damp(14, dt) : ease)
    })
    const ahead = FEET_AHEAD[act] ?? (seat ? 0.36 : 0)
    this.pose.feet = [1, -1].map((sign) => {
      const part = THREE.MathUtils.euclideanModulo(this.stride + (sign > 0 ? 0 : 0.5), 1)
      const foot = vec(0, act === 'sleep' ? 0.08 : 0, ahead + sign * 0.05).lerp(footAt(part, this.strideLength() / size), walking)
      return foot.setX(sign * lerp(seat ? 0.15 : 0.1, 0.06, walking))
    })
    const look = act === 'sleep' ? 0 : this.glance(visitor, time)
    this.pose.headYaw += (look - this.pose.headYaw) * damp(4, dt)
    this.pose.act = act
    this.pose.speed = this.speed

    const turn = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw)
    this.body.begin(new THREE.Matrix4().compose(this.position, turn, vec(size, size, size)))
    if (this.animateModel(beat, act, hold, isStaying)) {
      if (hold === 'kite' || hold === 'ball' || hold === 'lamp') drawLoad(this.body, hold, this.pose, this.down, bounce * walking, time)
      return
    }
    drawPerson(this.body, this.person, SKINS[this.seed % SKINS.length], this.pose)
    drawLoad(this.body, hold, this.pose, this.down, bounce * walking, time)
    if (seat) drawFurniture(this.body, act)
  }

  /** Cử động bằng model thật, trả về false thì phải vẽ khối. */
  private animateModel(beat: Beat, act: Act, hold: Hold, isStaying: boolean) {
    const { npc } = this
    if (!npc) return false
    const isMoving = !isStaying && this.speed > 0.1
    const clip = pickClip(npc, act, hold, isMoving, this.speed > 2)
    const holder = npc.root.parent!
    holder.visible = clip !== null
    if (!clip) return false
    holder.position.copy(this.position)
    holder.rotation.y = this.yaw
    const isDropped = isStaying && this.down > 0.5
    npc.pose(beat, this.pose.headYaw, clip, isMoving ? this.speed / CLIP_SPEED[clip] : 1, isDropped ? LOADS[hold] : null)
    return true
  }

  /** Bảy lại gần thì ngó theo, không thì nhìn quanh. */
  private glance({ x, z }: THREE.Vector3, time: number) {
    const dx = x - this.position.x
    const dz = z - this.position.z
    const turn = shortest(Math.atan2(dx, dz) - this.yaw)
    if (Math.hypot(dx, dz) < 3.5 && Math.abs(turn) < 1.9) return clamp(turn, -1, 1)
    return Math.sin(time * 0.45) * 0.3
  }

  /** Chỗ đặt câu nói, trên đầu */
  get overhead() {
    return this.position.clone().add(vec(0, (this.pose.neck.y + 0.62) * BODIES[this.person.body].size, 0))
  }

  get isAsleep() {
    return this.pose.act === 'sleep'
  }
}

/** Người kia cách bao xa nếu đang ở ngay trước mặt, không thì coi như rất xa. */
function aheadGap(from: THREE.Vector3, along: THREE.Vector3, other: THREE.Vector3) {
  const dx = other.x - from.x
  const dz = other.z - from.z
  const gap = Math.hypot(dx, dz)
  return gap > 0.01 && dx * along.x + dz * along.z > gap * 0.6 ? gap : Infinity
}

function canStep(from: THREE.Vector3, move: THREE.Vector3) {
  const x = from.x + move.x
  const z = from.z + move.z
  const y = groundHeight(x, z)
  return y > -0.35 && Math.abs(y - groundHeight(from.x, from.z)) < 0.4 && !isBlocked(x, y + 0.5, z, 0.25)
}

const BUBBLE_WIDTH = 768 // cỡ tấm vẽ, chữ 36 thành 15 px trên màn hình
const BUBBLE_HEIGHT = 96
const BUBBLE_SCALE = 15 / 36
const EDGE = 0.96
/** Góc trên bên trái có bảng việc và nút, câu nói cao ngang đó thì né sang phải. Tính bằng pixel */
const CORNER = { width: 400, height: 215 }

/** Giữ cỡ chữ theo pixel màn hình và đẩy bảng vào trong khi người nói đứng sát mép. */
function fitOnScreen(sprite: THREE.Sprite, camera: THREE.PerspectiveCamera, textWidth: number) {
  const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / window.innerHeight
  sprite.scale.set(BUBBLE_WIDTH, BUBBLE_HEIGHT, 1).multiplyScalar(BUBBLE_SCALE * perPixel)
  sprite.updateMatrixWorld()
  const at = sprite.position.clone().project(camera)
  const half = (textWidth * BUBBLE_SCALE) / window.innerWidth
  const isSeen = at.z < 1 && Math.abs(at.x) < 1
  const isBesideCorner = (1 - at.y) * window.innerHeight < 2 * CORNER.height
  const leftEdge = isBesideCorner ? (2 * CORNER.width) / window.innerWidth - 1 : -EDGE
  const shift = isSeen ? clamp(at.x, leftEdge + half, EDGE - half) - at.x : 0
  sprite.center.x = 0.5 - (shift * window.innerWidth) / (2 * BUBBLE_WIDTH * BUBBLE_SCALE)
}

// --- Câu buột miệng: bảng chữ trên đầu, mỗi lúc một người ---

function createBubble() {
  const canvas = document.createElement('canvas')
  canvas.width = BUBBLE_WIDTH
  canvas.height = BUBBLE_HEIGHT
  const context = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, sizeAttenuation: false }))
  sprite.renderOrder = 10
  sprite.visible = false
  sprite.frustumCulled = false
  let textWidth = 0
  sprite.onBeforeRender = (_renderer, _scene, camera) => fitOnScreen(sprite, camera as THREE.PerspectiveCamera, textWidth)
  let left = 0
  let owner: Villager | null = null

  function write(text: string) {
    context.clearRect(0, 0, BUBBLE_WIDTH, BUBBLE_HEIGHT)
    context.font = "600 36px 'Saira Semi Condensed', system-ui, sans-serif"
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    textWidth = Math.min(750, context.measureText(text).width + 56)
    context.fillStyle = 'rgba(28, 20, 14, 0.82)'
    context.beginPath()
    context.roundRect((BUBBLE_WIDTH - textWidth) / 2, 14, textWidth, 68, 20)
    context.fill()
    context.fillStyle = '#fff3d6'
    context.fillText(text, BUBBLE_WIDTH / 2, 50, 720)
    texture.needsUpdate = true
  }

  return {
    sprite,
    update(dt: number, visitor: THREE.Vector3, crowd: Villager[]) {
      left -= dt
      if (owner && left > 0) sprite.position.copy(owner.overhead)
      sprite.visible = left > 0
      if (left > -2 || getDay().carrying) return
      owner = crowd.find(({ hasSpoken, isAsleep, person, position }) => !hasSpoken && !isAsleep && person.line && position.distanceTo(visitor) < TALK_RANGE) ?? null
      if (!owner) return
      owner.hasSpoken = true
      left = TALK_SEC
      write(owner.person.line)
    },
    silence() {
      left = 0
      owner = null
    },
    dispose() {
      texture.dispose()
      sprite.material.dispose()
    },
  }
}

/** Dân làng sống trên bến theo lịch từng buổi. Cả đám chỉ có bốn InstancedMesh. */
export function createVillagers(quality: Quality) {
  const group = new THREE.Group()
  const meshes = new Map<Shape, THREE.InstancedMesh>()
  const bubble = createBubble()
  /** số khối của mọi người, và của những người có bóng nắng */
  const filled = new Map<Shape, number>()
  const casting = new Map<Shape, number>()
  let part: DayPart | null = null
  let crowd: Villager[] = []
  /** người của buổi này chưa ra vì chỗ của họ đang ở trước mắt Bảy */
  let waiting: Villager[] = []
  const npcs = new Map<string, Npc>()
  let isGone = false

  // chỗ chứa tối đa cho mỗi người, kể cả đồ cầm theo
  for (const [shape, room] of [['limb', 22], ['head', 3], ['hat', 1], ['basket', 3]] as const) {
    const geometry = SHAPES[shape](quality === 'low' ? 5 : 7)
    const mesh = new THREE.InstancedMesh(geometry, underwater(new THREE.MeshStandardMaterial({ roughness: 0.88 })), PEOPLE.length * room)
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    meshes.set(shape, mesh)
    group.add(mesh)
    // người có bóng nắng xếp trước, lượt vẽ bóng chỉ vẽ tới đó
    mesh.onBeforeShadow = () => (mesh.count = casting.get(shape)!)
    mesh.onAfterShadow = () => (mesh.count = filled.get(shape)!)
  }
  watchThrough(meshes.get('limb')!)
  const blob = createContactShadow([1, 1])
  const blobs = new THREE.InstancedMesh(blob.geometry, blob.material, PEOPLE.length)
  blobs.frustumCulled = false
  group.add(blobs, bubble.sprite)

  /** Bảy có đang nhìn thấy chỗ này không. Chưa vẽ lần nào hay màn đang tối thì không thấy gì. */
  const canSee = (position: THREE.Vector3) => !getDay().night && (isInView(position, 1) ?? false)

  /** Sang buổi: ai đang ở trước mắt Bảy thì đi bộ tới chỗ mới, khuất mắt thì có mặt ở đó luôn. */
  function callOut(next: DayPart) {
    part = next
    bubble.silence()
    const before = new Map(crowd.map((villager) => [villager.person.id, villager]))
    waiting = []
    PEOPLE.forEach((person, seed) => {
      const route = person[next]
      const villager = before.get(person.id)
      if (villager) {
        villager.hasSpoken = false
        villager.isLeaving = !route
      }
      if (!route) return
      const fresh = new Villager(person, route, seed)
      fresh.npc = npcs.get(person.id) ?? null
      if (!villager) waiting.push(fresh)
      else if (canSee(villager.position) || canSee(fresh.position)) villager.walkTo(route)
      else villager.moveTo(route)
    })
  }

  /** Người mới tới và người ra về đều chờ lúc khuất mắt Bảy. */
  function swap() {
    if (!waiting.length && !crowd.some(({ isLeaving }) => isLeaving)) return
    crowd = crowd.filter(({ isLeaving, position, npc }) => {
      const isStaying = !isLeaving || canSee(position)
      if (!isStaying && npc) npc.root.parent!.visible = false
      return isStaying
    })
    crowd.push(...waiting.filter(({ position }) => !canSee(position)))
    waiting = waiting.filter((villager) => !crowd.includes(villager))
  }

  /** Model tải lần lượt khi đã đứng ở bến. */
  async function dress() {
    for (const id of MODELLED) {
      const npc = await loadNpc(id, quality)
      if (isGone) return npc?.dispose()
      if (!npc) continue
      const holder = new THREE.Group()
      holder.name = id
      holder.visible = false
      holder.add(npc.root)
      group.add(holder)
      npcs.set(id, npc)
      for (const villager of [...crowd, ...waiting]) if (villager.person.id === id) villager.npc = npc
    }
  }

  function fillMeshes() {
    meshes.forEach((mesh) => (mesh.count = 0))
    const seen = crowd.filter(({ isSeen }) => isSeen)
    const put = ({ body }: Villager) => {
      for (const { shape, matrix, color } of body.parts) {
        const mesh = meshes.get(shape)!
        mesh.setMatrixAt(mesh.count, matrix)
        mesh.setColorAt(mesh.count, color)
        mesh.count += 1
      }
    }
    // máy yếu không có bóng nắng
    const isLit = ({ hasShadow }: Villager) => hasShadow && quality !== 'low'
    seen.filter(isLit).forEach(put)
    meshes.forEach(({ count }, shape) => casting.set(shape, count))
    const shaded = seen.filter((villager) => !isLit(villager))
    shaded.forEach(put)
    meshes.forEach((mesh, shape) => {
      filled.set(shape, mesh.count)
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    })
    shaded.forEach(({ position }, i) => blobs.setMatrixAt(i, new THREE.Matrix4().makeScale(0.7, 1, 0.7).setPosition(position.x, position.y + 0.003, position.z)))
    blobs.count = shaded.length
    blobs.instanceMatrix.needsUpdate = true
  }

  return {
    group,
    update(time: number, dt: number, visitor: THREE.Vector3, wanted: DayPart) {
      if (!part) void dress()
      if (wanted !== part) callOut(wanted)
      swap()
      for (const villager of crowd) villager.update(dt, time, visitor, crowd)
      bubble.update(dt, visitor, crowd)
      fillMeshes()
    },
    dispose() {
      isGone = true
      npcs.forEach((npc) => npc.dispose())
      meshes.forEach((mesh) => mesh.dispose())
      bubble.dispose()
    },
  }
}
