import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadOptional } from '../../engine/assets'
import type { Obstacle } from '../../engine/player'
import type { Quality } from '../../game/types'
import type { Placement } from '../creatures'
import { seeded } from '../noise'
import { type Cell, type Detail, DEN_LOOK, buildCells, bakedRock, loadGrain, swaying } from '../scatter'
import type { Site } from '../terrain'
import type { WallPart } from './part'
import { WALL_LOBSTER_SPOTS, WALL_ORNATE_SPOTS } from './site'

type Random = () => number

// Hệ toạ độ của hang: gốc giữa cửa, +z nhìn ra ngoài, x sang ngang, mét theo model

const DEN_MODELS = ['den_0', 'den_1']
const STONE_MODELS = ['rock_0', 'rock_3']

const GREEN_SIZE = 0.78
const ORNATE_SIZE = 0.98
const SIZE_SPREAD = 0.14
const SET_BACK = 0.22 // tôm nằm lùi sau cửa chừng này, như hang ở rạn
const SINK = 0.05
const MAX_PITCH = 0.62 // trên mặt vách hang ngả theo dốc thì lòng hang mới không bị đất lấp
const MAX_ROLL = 0.35

// Hang dày đặc dọc mép vách nên giữ bản đẹp ngắn hơn rạn. Đá chèn ở bản nhẹ là đủ, near 0 là không dùng bản nặng
const DEN_DETAIL: Record<Quality, Detail> = {
  low: { near: 1, middle: 6, reach: 9 },
  medium: { near: 2, middle: 9, reach: 13 },
  high: { near: 6, middle: 14, reach: 24 },
}
const STONE_DETAIL: Record<Quality, Detail> = {
  low: { near: 0, middle: 9, reach: 13 },
  medium: { near: 0, middle: 12, reach: 20 },
  high: { near: 5, middle: 18, reach: 32 },
}

interface Den {
  spot: Placement
  yaw: number
  size: number
  model: string
  matrix: THREE.Matrix4
}

/** Độ cao đáy so với chỗ tôm nằm, tại điểm lệch ngang u và ra trước v */
function riseAt(site: Site, { x, z }: Placement, yaw: number, u: number, v: number) {
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  return site.height(x + cos * u + sin * v, z - sin * u + cos * v) - site.height(x, z)
}

const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length

// ---------- Hướng cửa ----------

const TURN_STEPS = 12
const TURN_COST = 0.6
const GENTLE = 0.35 // dốc thoải cỡ này thì hang nghiêng theo được
const MOUTH_GENTLE = 0.2 // trước cửa dốc hơn mức này thì tôm bò ra là chui vào cát, tay thợ không với tới
const BLOCKED_COST = 8
const MOUTH_POINTS = [[-0.5, 0.7], [0, 0.7], [0.5, 0.7], [-0.4, 1.4], [0.4, 1.4]]
const BODY_POINTS = [[-1.2, -0.3], [1.2, -0.3], [-1.2, -1.5], [0, -1.5], [1.2, -1.5]]

/** Chỗ xấu: dốc lấp trước cửa, đất hụt dưới thân, hoặc hai bên cửa cao thấp lệch nhau */
function yawCost(site: Site, spot: Placement, turn: number) {
  const rises = (points: number[][], gentle = GENTLE) => points.map(([u, v]) => riseAt(site, spot, spot.yaw + turn, u, v) - gentle * v)
  const blocked = mean(rises(MOUTH_POINTS, MOUTH_GENTLE).map((rise) => Math.max(0, rise - 0.1)))
  const hanging = mean(rises(BODY_POINTS).map((rise) => Math.max(0, -rise - 0.2)))
  const [left, right] = rises([[-1, 0], [1, 0]])
  const lopsided = Math.max(0, Math.abs(left - right) - 0.6)
  return blocked * BLOCKED_COST + hanging + lopsided + Math.abs(turn) * TURN_COST
}

/** Hướng cửa hang thật. Giữ hướng thiết kế; chỗ nào hướng đó úp mặt vào vách thì xoay ít nhất có thể cho cửa thoáng */
export function openYaw(site: Site, spot: Placement) {
  const turns = Array.from({ length: TURN_STEPS * 2 + 1 }, (_, i) => ((i - TURN_STEPS) / TURN_STEPS) * Math.PI)
  const costs = turns.map((turn) => yawCost(site, spot, turn))
  return spot.yaw + turns[costs.indexOf(Math.min(...costs))]
}

// ---------- Đặt hang ----------

const clampTilt = (slope: number, limit: number) => THREE.MathUtils.clamp(Math.atan(slope), -limit, limit)

/** Nghiêng theo mặt dốc dưới chân hang, dốc quá thì chỉ nghiêng tới mức đá còn đứng vững */
function denTilt(site: Site, spot: Placement, yaw: number) {
  const rise = (u: number, v: number) => riseAt(site, spot, yaw, u, v)
  const pitch = clampTilt((mean([rise(-0.8, -1.2), rise(0.8, -1.2)]) - mean([rise(-0.6, 0.6), rise(0.6, 0.6)])) / 1.8, MAX_PITCH)
  const roll = clampTilt((mean([rise(1, 0.2), rise(1, -1)]) - mean([rise(-1, 0.2), rise(-1, -1)])) / 2, MAX_ROLL)
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'))
}

function createDen(site: Site, spot: Placement, baseSize: number, model: string, random: Random): Den {
  const size = baseSize + (random() - 0.5) * SIZE_SPREAD
  const yaw = openYaw(site, spot) + (random() - 0.5) * 0.2
  const stretch = new THREE.Vector3(size * (0.94 + random() * 0.14), size * (0.95 + random() * 0.15), size)
  const floor = new THREE.Vector3(spot.x, site.height(spot.x, spot.z) - SINK, spot.z)
  const matrix = new THREE.Matrix4().compose(floor, denTilt(site, spot, yaw), stretch)
  return { spot, yaw, size, model, matrix: matrix.multiply(new THREE.Matrix4().makeTranslation(0, 0, SET_BACK)) }
}

function placeDens(site: Site, random: Random) {
  const create = (size: number) => (spot: Placement, i: number) => createDen(site, spot, size, DEN_MODELS[i % DEN_MODELS.length], random)
  return [...WALL_LOBSTER_SPOTS.map(create(GREEN_SIZE)), ...WALL_ORNATE_SPOTS.map(create(ORNATE_SIZE))]
}

// ---------- Đá chèn ----------

interface Stone {
  model: string
  matrix: THREE.Matrix4
}

const STONE_HEIGHT = 1.1
const GAP_ALLOWED = 0.12
// chân hang: hai bên cửa, hai hông và lưng
const FEET = [[-1.1, 0.1], [1.1, 0.1], [-1.15, -0.85], [1.15, -0.85], [-0.6, -1.5], [0.6, -1.5]]
// chỗ đặt đá tựa cho mỗi hang một dáng: ngang, trước sau
const LEANERS = [[-1.55, -0.35], [1.5, -0.5], [-1.3, -1.5], [1.35, -1.45], [0.2, -2]]
const LEANERS_PER_DEN = 2
const STANDABLE = 0.8 // đáy dốc hơn mức này thì đá tựa nhìn như dán lên vách

const pick = <T,>(list: T[], random: Random) => list[Math.floor(random() * list.length)]

/** Đá nhét dưới một chân hang còn hở, cao đủ từ đất lên tới chân */
function wedge(site: Site, den: Den, [u, v]: number[], random: Random): Stone | null {
  const foot = new THREE.Vector3(u, 0, v).applyMatrix4(den.matrix)
  const ground = site.height(foot.x, foot.z)
  const gap = foot.y - ground
  if (gap < GAP_ALLOWED) return null
  const tall = (gap + 0.6) / STONE_HEIGHT
  const wide = Math.max(0.45, Math.min(tall, 1) * 0.8)
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random() * 6.28, 0))
  const at = new THREE.Vector3(foot.x, ground - 0.25, foot.z)
  return { model: pick(STONE_MODELS, random), matrix: new THREE.Matrix4().compose(at, turn, new THREE.Vector3(wide, tall, wide)) }
}

function canStand(site: Site, matrix: THREE.Matrix4) {
  const at = new THREE.Vector3().setFromMatrixPosition(matrix)
  return site.normal(at.x, at.z, new THREE.Vector3()).y > STANDABLE
}

/** Đá tựa quanh thân, chừa phía trước cửa */
function leaners(site: Site, den: Den, random: Random): Stone[] {
  const first = Math.floor(random() * LEANERS.length)
  const stones = Array.from({ length: LEANERS_PER_DEN }, (_, i) => {
    const [u, v] = LEANERS[(first + i * 2) % LEANERS.length]
    const at = new THREE.Vector3(u, 0, v).applyMatrix4(den.matrix)
    const scale = den.size * (0.4 + random() * 0.4)
    at.y = site.height(at.x, at.z) - scale * 0.15
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler((random() - 0.5) * 0.6, random() * 6.28, (random() - 0.5) * 0.6, 'YXZ'))
    return { model: pick(STONE_MODELS, random), matrix: new THREE.Matrix4().compose(at, turn, new THREE.Vector3(scale, scale * (0.8 + random() * 0.5), scale)) }
  })
  return stones.filter(({ matrix }) => canStand(site, matrix))
}

function placeStones(site: Site, dens: Den[], random: Random) {
  return dens.flatMap((den) => {
    const wedges = FEET.map((foot) => wedge(site, den, foot, random)).filter((stone) => stone !== null)
    return [...wedges, ...leaners(site, den, random)]
  })
}

// ---------- Vật cản ----------

// Lưng và hai vách bên. Cửa để trống: người bơi dừng cách con tôm một tầm tay
const DEN_BODY = [
  { at: [0, 0.5, -1.05], radius: 0.75 },
  { at: [-1.05, 0.4, -0.55], radius: 0.45 },
  { at: [1.05, 0.4, -0.55], radius: 0.45 },
]

const denObstacles = ({ matrix, size }: Den): Obstacle[] =>
  DEN_BODY.map(({ at, radius }) => ({ center: new THREE.Vector3(...at).applyMatrix4(matrix), radius: radius * size }))

// ---------- Cờ vàng mốc 5 m ----------

const ROPE_NAME = 'anchor_line'
// dây neo ở độ sâu 5 m, toạ độ trong boat.glb
const ROPE_AT_5M = new THREE.Vector3(0.09, -5, 4.375)
const ROPE_LEAN = 0.11 // dây xiên ra trước khi xuống sâu
const FLAG_WIDTH = 0.7
const FLAG_HEIGHT = 0.44
const FLAG_COLOR = '#ffc60a'
const FLAG_GLOW = 0.22 // vải phản quang, để vàng không bị nước nuốt thành xanh

/** Vải chùng: gợn sóng sẵn và trĩu dần ra đầu cờ */
function clothGeometry() {
  const cloth = new THREE.PlaneGeometry(FLAG_WIDTH, FLAG_HEIGHT, 14, 4).translate(FLAG_WIDTH / 2, 0, 0)
  const position = cloth.attributes.position
  for (let i = 0; i < position.count; i++) {
    const along = position.getX(i) / FLAG_WIDTH
    const y = position.getY(i)
    position.setZ(i, Math.sin(along * 8 + y * 2) * 0.07 * along)
    position.setY(i, y * (1 - 0.25 * along) - 0.12 * along * along)
  }
  cloth.computeVertexNormals()
  return cloth
}

/** Lá cờ và hai nút buộc ôm quanh dây, gộp một khối để vẽ một lần */
function flagGeometry() {
  const knots = [-1, 1].map((side) => new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8).translate(0, side * FLAG_HEIGHT * 0.44, 0))
  return mergeGeometries([clothGeometry(), ...knots]).rotateX(-ROPE_LEAN).translate(...ROPE_AT_5M.toArray())
}

function createFlag() {
  const cloth = new THREE.MeshStandardMaterial({ color: FLAG_COLOR, emissive: FLAG_COLOR, emissiveIntensity: FLAG_GLOW, roughness: 0.8 })
  const weight = `pow(clamp((position.x - ${ROPE_AT_5M.x}) / ${FLAG_WIDTH}, 0.0, 1.0), 1.4)`
  const flag = new THREE.Mesh(flagGeometry(), swaying(0.16, weight, 'wall-flag')(cloth))
  flag.frustumCulled = false
  // thuyền dập dềnh kéo dây theo, nên cờ mượn luôn chỗ đứng của dây
  flag.onBeforeRender = (_renderer, scene) => {
    const rope = scene.getObjectByName(ROPE_NAME)
    if (rope) flag.matrixWorld.copy(rope.matrixWorld)
  }
  return flag
}

// ---------- Ráp ----------

async function buildRocks(dens: Den[], stones: Stone[], quality: Quality): Promise<Cell[]> {
  const [rocks, grain] = await Promise.all([loadOptional('env/rocks.glb'), loadGrain()])
  if (!rocks) return []
  const build = (model: string, items: Stone[], detail: Detail) => {
    const matrices = items.filter((item) => item.model === model).map(({ matrix }) => matrix)
    return buildCells(rocks.scene, model, matrices, bakedRock(`wall-${model}`, grain, DEN_LOOK), undefined, detail)
  }
  return [
    ...DEN_MODELS.flatMap((model) => build(model, dens, DEN_DETAIL[quality])),
    ...STONE_MODELS.flatMap((model) => build(model, stones, STONE_DETAIL[quality])),
  ]
}

export async function createDens(site: Site, quality: Quality): Promise<WallPart> {
  const random = seeded(77)
  const dens = placeDens(site, random)
  const stones = placeStones(site, dens, random)
  return {
    cells: await buildRocks(dens, stones, quality),
    objects: [createFlag()],
    obstacles: dens.flatMap(denObstacles),
  }
}
