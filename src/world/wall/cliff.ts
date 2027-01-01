import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadOptional } from '../../engine/assets'
import type { Obstacle } from '../../engine/player'
import type { Quality } from '../../game/types'
import { noise2, seeded } from '../noise'
import { type Cell, type Detail, CLIFF_LOOK, buildCells, groundMatrix, loadGrain, obstacleFor, reefRock } from '../scatter'
import type { Site } from '../terrain'
import type { WallPart } from './part'
import { FOOT_Z, WALL_LOBSTER_SPOTS, WALL_ORNATE_SPOTS, landmark } from './site'

type Random = () => number

// Tấm vách gốc là một mặt đá hở lưng, ngả ra sau. Dựng lại cho mặt đẹp quay thẳng +z, gốc ở giữa tấm
const PANEL_FACING = new THREE.Vector3(-0.071, 0.651, 0.755).normalize()
const PANEL_MIDDLE = new THREE.Vector3(0.2, 3.3, 1.8)

const SPOT_CLEARANCE = 1.3
const SPOT_REACH = 1.1
const FAN_CLEARANCE = 1.35
const CRACK_HALF = 1.05
const CRACK_Z = [8, 20]
const SWIMMER_RADIUS = 0.3

const LIP = landmark('lm_lip')
const CRACK = landmark('lm_crack')
const FAN = landmark('lm_fan')
const STACK = landmark('lm_boulder')

const smooth = THREE.MathUtils.smoothstep
const lerp = THREE.MathUtils.lerp

interface KeepOut {
  center: THREE.Vector3
  radius: number
}

/** Chỗ để trống: quanh từng con tôm và quạt san hô. Khe nứt xét riêng trong inCrack */
function keepOuts(site: Site): KeepOut[] {
  const at = (x: number, z: number, radius: number) => ({ center: new THREE.Vector3(x, site.height(x, z) + 0.35, z), radius })
  const spots = [...WALL_LOBSTER_SPOTS, ...WALL_ORNATE_SPOTS]
  return [at(FAN.x, FAN.z, FAN_CLEARANCE), ...spots.map(({ x, z }) => at(x, z, SPOT_CLEARANCE))]
}

function inCrack({ x, z }: THREE.Vector3, margin: number) {
  return Math.abs(x - CRACK.x) < CRACK_HALF + margin && z > CRACK_Z[0] && z < CRACK_Z[1]
}

function isFree(point: THREE.Vector3, margin: number, outs: KeepOut[]) {
  return !inCrack(point, margin) && outs.every(({ center, radius }) => center.distanceTo(point) > radius + margin)
}

// ---------- Hình dạng vách ----------
// Mỗi điểm trên vách có toạ độ (x, t): t là quãng đường đi từ thềm trên, qua mép, xuống chân vách.
// Tấm đá được trải theo (x, t) rồi đẩy ra khỏi mặt đáy, nên vách kín từ trên xuống dưới.

const LEDGE_BACK = 1.6 // đá lấn vào thềm trên
const APRON = 2.2 // đá lấn ra thềm dưới
const FACE_DROP = 8
const FACE_LENGTH = Math.hypot(FOOT_Z - LIP.z, FACE_DROP)
const PATH_LENGTH = LEDGE_BACK + FACE_LENGTH + APRON
const MIDDLE_DEPTH = 14
const MIDDLE_Z = (LIP.z + FOOT_Z) / 2

const BURIED = 0.6 // mép tấm luôn chìm dưới mặt đáy chừng này
const BULGE = 1.1
const STRATUM = 3.1 // bề dày một thớ đá
const OVERHANG = 1.15

/** Vách lượn vào ra theo x, đo ở lưng chừng dốc */
function faceShift(site: Site, x: number) {
  let z = 7
  while (z < 24 && site.height(x, z) > -MIDDLE_DEPTH) z += 0.1
  return z - MIDDLE_Z
}

function shiftTable(site: Site) {
  const from = -WALL_HALF - 12
  const table = Array.from({ length: (WALL_HALF + 12) * 4 + 1 }, (_, i) => faceShift(site, from + i * 0.5))
  return (x: number) => {
    const at = THREE.MathUtils.clamp((x - from) * 2, 0, table.length - 1.001)
    const i = Math.floor(at)
    return lerp(table[i], table[i + 1], at - i)
  }
}

function pathZ(t: number) {
  const down = THREE.MathUtils.clamp((t - LEDGE_BACK) / FACE_LENGTH, 0, 1)
  return LIP.z - LEDGE_BACK + Math.min(t, LEDGE_BACK) + down * (FOOT_Z - LIP.z) + Math.max(0, t - LEDGE_BACK - FACE_LENGTH)
}

/** Hướng đẩy đá ra: ngang trên mặt vách, ngửa dần lên ở hai thềm */
function pushDirection(t: number) {
  const onFace = smooth(t, 0, LEDGE_BACK + 1) * (1 - smooth(t, PATH_LENGTH - APRON - 1, PATH_LENGTH))
  return new THREE.Vector3(0, lerp(1, 0.25, onFace), lerp(0.2, 1, onFace)).normalize()
}

/** Khối nhô và thớ đá: nhô dần ra rồi hụt vào đột ngột thành mỏm treo */
function relief(x: number, t: number) {
  const buttress = (noise2(x * 0.13, t * 0.16 + 20) * 0.5 + 0.5) * BULGE
  const layer = (t + noise2(x * 0.09, 51) * 1.5 + noise2(x * 0.35, t * 0.2) * 0.35) / STRATUM
  const rise = layer - Math.floor(layer)
  const shelf = smooth(rise, 0, 0.72) * (1 - smooth(rise, 0.8, 1))
  const strength = smooth(noise2(x * 0.11, Math.floor(layer) * 9.7), -0.5, 0.5)
  // hai đầu thấp dần để đá ôm vào thềm, không dựng thành gai
  const body = lerp(0.3, 1, smooth(t, 0.8, LEDGE_BACK + 2.6) * (1 - smooth(t, PATH_LENGTH - APRON - 3, PATH_LENGTH - APRON)))
  return 0.25 + (buttress + shelf * strength * OVERHANG) * body
}

/** 1 là đá phủ đầy, 0 là chừa trống */
function coverage(point: THREE.Vector3, t: number, outs: KeepOut[]) {
  const fray = noise2(point.x * 0.8, t * 0.8) * 0.5 // mép lởm chởm, không tròn vành vạnh
  const ends = smooth(t, 0, 1.4) * (1 - smooth(t + fray, PATH_LENGTH - 2.4, PATH_LENGTH - 0.3))
  const crack = smooth(Math.abs(point.x - CRACK.x), CRACK_HALF, CRACK_HALF + 0.7)
  return outs.reduce((open, { center, radius }) => open * smooth(center.distanceTo(point) + Math.min(fray, 0), radius, radius + 1.1), ends * crack)
}

// ---------- Tấm vách ----------

interface Edge {
  a: THREE.Vector3
  b: THREE.Vector3
}

interface Panel {
  points: THREE.Vector3[]
  /** 0 ở mép hở, 1 khi đã vào đủ sâu trong tấm */
  inner: number[]
  /** Đỉnh trùng chỗ nhau (tách vì UV) dùng chung một số, để pháp tuyến liền mạch */
  weld: number[]
  index: number[]
  uv: THREE.BufferAttribute
  material: THREE.Material
}

const RIM_WIDTH = 1.3

function firstMesh(root: THREE.Object3D) {
  let found: THREE.Mesh | undefined
  root.traverse((node) => {
    if (!found && (node as THREE.Mesh).isMesh) found = node as THREE.Mesh
  })
  return found!
}

function weldIds(points: THREE.Vector3[]) {
  const ids = new Map<string, number>()
  return points.map(({ x, y, z }) => {
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
    if (!ids.has(key)) ids.set(key, ids.size)
    return ids.get(key)!
  })
}

/** Cạnh chỉ thuộc một tam giác là mép hở của tấm */
function openEdges(points: THREE.Vector3[], weld: number[], index: number[]): Edge[] {
  const edges = new Map<string, { count: number; a: THREE.Vector3; b: THREE.Vector3 }>()
  index.forEach((from, i) => {
    const to = index[i % 3 === 2 ? i - 2 : i + 1]
    const id = [weld[from], weld[to]].sort((p, q) => p - q).join()
    edges.set(id, { count: (edges.get(id)?.count ?? 0) + 1, a: points[from], b: points[to] })
  })
  const flat = (point: THREE.Vector3) => point.clone().setZ(0)
  return [...edges.values()].filter(({ count }) => count === 1).map(({ a, b }) => ({ a: flat(a), b: flat(b) }))
}

const line = new THREE.Line3()
const nearest = new THREE.Vector3()

function distanceToRim(point: THREE.Vector3, rim: Edge[]) {
  const from = point.clone().setZ(0)
  return rim.reduce((best, { a, b }) => Math.min(best, line.set(a, b).closestPointToPoint(from, true, nearest).distanceTo(from)), Infinity)
}

/** Mặt phẳng tấm: z ra trước, y lên dọc sườn, x sang ngang */
function panelFrame() {
  const right = new THREE.Vector3(0, 1, 0).cross(PANEL_FACING).normalize()
  const up = PANEL_FACING.clone().cross(right)
  return new THREE.Matrix4().makeBasis(right, up, PANEL_FACING).transpose()
}

function readPanel({ geometry, material }: THREE.Mesh): Panel {
  const { position, uv } = geometry.attributes
  const frame = panelFrame()
  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(frame).sub(PANEL_MIDDLE),
  )
  const weld = weldIds(points)
  const index = Array.from(geometry.index!.array)
  const rim = openEdges(points, weld, index)
  const plainUv = new THREE.BufferAttribute(new Float32Array(uv.count * 2), 2)
  for (let i = 0; i < uv.count; i++) plainUv.setXY(i, uv.getX(i), uv.getY(i))
  const inner = points.map((point) => smooth(distanceToRim(point, rim), 0, RIM_WIDTH))
  return { points, inner, weld, index, uv: plainUv, material: material as THREE.Material }
}

// ---------- Trải tấm lên vách ----------

interface Slot {
  x: number
  t: number
  width: number
  height: number
  /** -1 là lật gương hoặc lật ngược đầu */
  flipX: number
  flipY: number
  depth: number
}

const WALL_HALF = 44
const COLUMNS = 12
const COLUMNS_PER_SECTION = 2
const ROWS = [4, 8.3]

function slotsFor(column: number, random: Random): Slot[] {
  const step = (WALL_HALF * 2) / COLUMNS
  return ROWS.map((t, row) => ({
    x: -WALL_HALF + step * (column + 0.3 + row * 0.5) + (random() - 0.5) * 1.5,
    t: t + (random() - 0.5) * 0.6,
    width: 0.68 + random() * 0.16,
    height: 0.92 + random() * 0.14,
    flipX: random() < 0.5 ? -1 : 1,
    flipY: random() < 0.5 ? -1 : 1,
    depth: 0.75 + random() * 0.4,
  }))
}

interface Cliff {
  site: Site
  outs: KeepOut[]
  shift: (x: number) => number
}

interface Laid {
  position: THREE.Vector3
  facing: THREE.Vector3
  x: number
  t: number
  cover: number
}

/** Đưa một đỉnh của tấm vào đúng chỗ trên vách */
function layPoint(point: THREE.Vector3, inner: number, slot: Slot, { site, outs, shift }: Cliff): Laid {
  const x = slot.x + point.x * slot.width * slot.flipX
  const t = THREE.MathUtils.clamp(slot.t - point.y * slot.height * slot.flipY, -0.5, PATH_LENGTH + 0.5)
  const z = pathZ(t) + shift(x) * smooth(t, 0, LEDGE_BACK)
  const position = new THREE.Vector3(x, site.height(x, z), z)
  const facing = pushDirection(t)
  const cover = smooth(coverage(position, t, outs) * inner, 0.42, 0.95) // mỏng quá thì chìm hẳn, khỏi sót mảnh vụn
  const out = relief(x, t) + point.z * slot.depth
  position.addScaledVector(facing, lerp(-BURIED, Math.max(out, 0.05), cover))
  return { position, facing, x, t, cover }
}

/** Pháp tuyến tính lại theo hình mới, gộp các đỉnh trùng chỗ */
function weldedNormals(laid: Laid[], weld: number[], index: number[]) {
  const sums = Array.from(laid, () => new THREE.Vector3())
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]]
    ab.subVectors(laid[b].position, laid[a].position)
    ac.subVectors(laid[c].position, laid[a].position)
    ab.cross(ac)
    sums[weld[a]].add(ab)
    sums[weld[b]].add(ab)
    sums[weld[c]].add(ab)
  }
  // mảnh gập đôi có hai mặt triệt tiêu nhau: mượn hướng vách, không thì ra pháp tuyến rỗng và điểm ảnh hỏng
  weld.forEach((id, i) => sums[id].lengthSq() < 1e-12 && sums[id].copy(laid[i].facing))
  sums.forEach((sum) => sum.normalize())
  return new THREE.BufferAttribute(new Float32Array(weld.flatMap((id) => sums[id].toArray())), 3)
}

function layPanel(panel: Panel, slot: Slot, cliff: Cliff) {
  const laid = panel.points.map((point, i) => layPoint(point, panel.inner[i], slot, cliff))
  // lật một chiều thì mặt tam giác quay vào trong, phải đảo thứ tự đỉnh
  const mirrored = slot.flipX * slot.flipY < 0
  const index = mirrored ? panel.index.slice().reverse() : panel.index
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(laid.flatMap(({ position }) => position.toArray())), 3))
  geometry.setAttribute('normal', weldedNormals(laid, panel.weld, index))
  geometry.setAttribute('uv', panel.uv)
  return { geometry, laid }
}

type Grain = Awaited<ReturnType<typeof loadGrain>>

// Một đoạn vách rộng chừng 20 m: tới gần mới vẽ bản đẹp
const WALL_DETAIL: Detail = { near: 1.2, middle: 9, reach: 6 }
const WALL_BASE = -18.6

/** Mỗi đoạn vách là một khối riêng, đưa qua buildCells để dùng chung cách ẩn hiện với rạn */
function sectionCells(name: string, at: THREE.Vector3, levels: THREE.BufferGeometry[][], material: THREE.Material, grain: Grain): Cell[] {
  const root = new THREE.Group()
  levels.forEach((geometries, level) => {
    const geometry = mergeGeometries(geometries).translate(-at.x, -at.y, -at.z)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = level === 0 ? name : `${name}_lod${level}`
    root.add(mesh)
  })
  const matrix = new THREE.Matrix4().setPosition(at)
  return buildCells(root, name, [matrix], reefRock('wall', grain, { ...CLIFF_LOOK, sandLine: 0 }), undefined, WALL_DETAIL)
}

function buildWall({ near, far }: Panels, cliff: Cliff, grain: Grain, random: Random): WallPart {
  const points: Laid[] = []
  const cells = Array.from({ length: COLUMNS / COLUMNS_PER_SECTION }, (_, section) => {
    const columns = Array.from({ length: COLUMNS_PER_SECTION }, (_, i) => section * COLUMNS_PER_SECTION + i)
    const slots = columns.flatMap((column) => slotsFor(column, random))
    // luôn lấy vật cản từ bản nhẹ nên mọi máy chạm như nhau
    const light = slots.map((slot) => layPanel(far, slot, cliff))
    light.forEach(({ laid }) => points.push(...laid))
    const levels = [light.map(({ geometry }) => geometry)]
    if (near) levels.unshift(slots.map((slot) => layPanel(near, slot, cliff).geometry))
    const at = new THREE.Vector3(slots[0].x, WALL_BASE, MIDDLE_Z)
    return sectionCells(`wall_${section}`, at, levels, (near ?? far).material, grain)
  })
  return { cells: cells.flat(), objects: [], obstacles: wallObstacles(points) }
}

const BUMP = 1
const BUMP_RADIUS = 0.9

/** Chia vách thành ô, mỗi ô một quả cầu áp sát sau chỗ nhô nhất */
function wallObstacles(points: Laid[]): Obstacle[] {
  const highest = new Map<string, Laid>()
  points.forEach((point) => {
    if (point.cover < 0.5) return
    const key = `${Math.round(point.x / BUMP)},${Math.round(point.t / BUMP)}`
    const top = highest.get(key)
    if (!top || point.position.dot(point.facing) > top.position.dot(point.facing)) highest.set(key, point)
  })
  return [...highest.values()].map(({ position, facing }) => ({
    center: position.clone().addScaledVector(facing, -BUMP_RADIUS),
    radius: BUMP_RADIUS,
  }))
}

// ---------- Đá tảng ----------

interface StoneKind {
  name: string
  /** bề ngang và phần chân chìm dưới đáy của model, mét */
  width: number
  sink: number
  shade: number
}

const PEBBLE: StoneKind = { name: 'boulder', width: 1.37, sink: 0.17, shade: 1 }
// đá góc cạnh, hợp với mảng vừa vỡ khỏi vách
const BLOCKS: StoneKind[] = [
  { name: 'rock_3', width: 1.7, sink: 0.3, shade: 1.5 },
  { name: 'rock_0', width: 1.8, sink: 0.25, shade: 1.5 },
]
const KINDS = [PEBBLE, ...BLOCKS]
const FOOTING = 0.16
const SCAN = 0.2 // độ đậm của ảnh quét gốc, bằng đá ở Bãi Rạn

const STONE_DETAIL: Record<Quality, Detail> = {
  low: { near: 2, middle: 9, reach: 24 },
  medium: { near: 4, middle: 12, reach: 42 },
  high: { near: 7, middle: 20, reach: 60 },
}

interface Stone {
  kind: StoneKind
  matrix: THREE.Matrix4
  /** bề ngang thật, mét */
  size: number
}

const PILE_COUNT = 15
const PILE_BLOCKS = 3
const PILE_PEBBLES = 9
const STRAY_COUNT = 26
const SOLID_SIZE = 0.6 // nhỏ hơn thì người bơi lướt qua, khỏi cần vật cản

const pickBlock = (random: Random) => BLOCKS[Math.floor(random() * BLOCKS.length)]

/** Đá nằm trên đáy, lăn nghiêng và dày mỏng khác nhau để không ra cùng một viên */
function lyingStone(site: Site, kind: StoneKind, x: number, z: number, size: number, random: Random): Stone {
  const scale = size / kind.width
  const tall = 0.9 + random() * 0.6
  const matrix = groundMatrix(site, x, z, scale, random() * 6.28, kind.sink * scale * tall, 0.7)
  matrix.multiply(new THREE.Matrix4().makeRotationX((random() - 0.5) * 0.7)).scale(new THREE.Vector3(1, tall, 1 + random() * 0.3))
  return { kind, matrix, size }
}

/** Đá rơi ở chân vách: mỗi đống một tảng lớn, vài tảng vừa dồn quanh và đá vụn */
function piles({ site, shift }: Cliff, random: Random): Stone[] {
  return Array.from({ length: PILE_COUNT }, (_, i) => {
    const cx = -WALL_HALF + ((i + random()) * WALL_HALF * 2) / PILE_COUNT
    const cz = FOOT_Z + shift(cx) + 1.8 + random() * 1.4
    const main = 1.6 + random() ** 1.5 * 2.2
    const around = (kind: StoneKind, size: number, spread: number) => {
      const angle = random() * 6.28
      const away = main * (0.45 + random() * spread)
      return lyingStone(site, kind, cx + Math.cos(angle) * away * 1.4, cz + Math.sin(angle) * away, size, random)
    }
    return [
      lyingStone(site, pickBlock(random), cx, cz, main, random),
      ...Array.from({ length: PILE_BLOCKS }, () => around(pickBlock(random), main * (0.3 + random() * 0.3), 0.3)),
      ...Array.from({ length: PILE_PEBBLES }, () => around(PEBBLE, 0.2 + random() ** 2 * 0.7, 1.2)),
    ]
  }).flat()
}

/** Đá lăn xa ra thềm sâu, thưa dần */
function strays(site: Site, random: Random): Stone[] {
  return Array.from({ length: STRAY_COUNT }, () => {
    const x = (random() * 2 - 1) * WALL_HALF
    const kind = random() < 0.5 ? PEBBLE : pickBlock(random)
    return lyingStone(site, kind, x, FOOT_Z + 3 + random() ** 2 * 28, 0.5 + random() ** 3 * 2.6, random)
  })
}

/** Ba tảng chồng nhìn thấy từ xa. Lệch khỏi mốc để chừa chỗ ba hang tôm quanh đó */
const STACK_SHIFT = { x: 0.8, z: 4 } // đứng sau lưng hai hang tôm, không chắn cửa
const STACKED: { kind: StoneKind; at: [number, number, number]; turn: [number, number, number]; scale: [number, number, number] }[] = [
  { kind: BLOCKS[0], at: [-0.75, 0, 0.15], turn: [0, 0.5, 0.06], scale: [1.35, 1.35, 1.35] },
  { kind: BLOCKS[1], at: [0.85, 0, -0.15], turn: [0, 0.3, -0.08], scale: [1.45, 1.6, 1.35] },
  { kind: BLOCKS[0], at: [0.05, 1.2, 0], turn: [0.1, 2.3, 0.16], scale: [1.5, 1.35, 1.3] },
]

function stack(site: Site): Stone[] {
  const x = STACK.x + STACK_SHIFT.x
  const z = STACK.z + STACK_SHIFT.z
  const base = new THREE.Vector3(x, site.height(x, z) - 0.1, z)
  return STACKED.map(({ kind, at, turn: [pitch, yaw, roll], scale }) => {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'))
    return { kind, size: scale[0] * kind.width, matrix: new THREE.Matrix4().compose(new THREE.Vector3(...at).add(base), turn, new THREE.Vector3(...scale)) }
  })
}

const middle = new THREE.Vector3()

/** Tảng đá có chừa hang tôm và khe nứt không */
function stoneFits({ matrix, size }: Stone, outs: KeepOut[]) {
  return isFree(middle.setFromMatrixPosition(matrix), size / 2, outs)
}

// ---------- Nạp model ----------

interface Panels {
  /** Điện thoại không có bản này, bản nhẹ dùng cho cả gần lẫn xa */
  near: Panel | null
  far: Panel
}

const load = async (file: string) => (await loadOptional(`env/${file}.glb`))?.scene

async function loadPanels(quality: Quality): Promise<Panels | null> {
  const [light, full] = await Promise.all([load('rock/rock_cliff_02_lod1'), quality === 'low' ? undefined : load('rock/rock_cliff_02_lod0')])
  if (!light) return null
  return { near: full ? readPanel(firstMesh(full)) : null, far: readPanel(firstMesh(light)) }
}

/** Gom các bản của một loại đá từ đẹp tới nhẹ, đặt tên theo lối buildCells tìm */
function stoneRoot(name: string, sources: (THREE.Object3D | undefined)[]) {
  const meshes = sources.filter((source) => source !== undefined).map(firstMesh)
  const root = new THREE.Group()
  meshes.forEach((source, level) => {
    // bản có ảnh riêng thì dùng ảnh của nó vì UV khác bản gần
    const own = source.material as THREE.MeshStandardMaterial
    const mesh = new THREE.Mesh(source.geometry, own.map ? own : meshes[0].material)
    mesh.name = level === 0 ? name : `${name}_lod${level}`
    root.add(mesh)
  })
  return root
}

/** Điện thoại bỏ bản đẹp nhất, lấy bản kế làm bản gần */
async function loadStones(quality: Quality) {
  const [light, far, rocks] = await Promise.all([
    load('rock/rock_boulder_05_lod1'),
    load('reef_far'),
    load('rocks'),
  ])
  const block = ({ name }: StoneKind) =>
    stoneRoot(name, [quality === 'low' ? undefined : rocks?.getObjectByName(name), rocks?.getObjectByName(`${name}_lod1`)])
  return new Map([
    [PEBBLE.name, stoneRoot(PEBBLE.name, [light, far?.getObjectByName('boulder_lod2')])],
    ...BLOCKS.map((kind) => [kind.name, block(kind)] as const),
  ])
}

function buildStones(roots: Map<string, THREE.Object3D>, cliff: Cliff, quality: Quality, grain: Grain, random: Random): WallPart {
  const loose = [...piles(cliff, random), ...strays(cliff.site, random)]
  const stones = [...stack(cliff.site), ...loose.filter((stone) => stoneFits(stone, cliff.outs))]
  const parts = KINDS.map((kind): WallPart => {
    const root = roots.get(kind.name)!
    const node = root.getObjectByName(kind.name)
    if (!node) return { cells: [], objects: [], obstacles: [] }
    const own = stones.filter((stone) => stone.kind === kind)
    const look = reefRock(kind.name, grain, { sandLine: kind.sink, footing: FOOTING, shade: kind.shade, scan: SCAN })
    return {
      cells: buildCells(root, kind.name, own.map(({ matrix }) => matrix), look, undefined, STONE_DETAIL[quality]),
      objects: [],
      obstacles: own.filter(({ size }) => size > SOLID_SIZE).flatMap(({ matrix }) => obstacleFor(node, matrix)),
    }
  })
  return joined(parts)
}

const joined = (parts: WallPart[]): WallPart => ({
  cells: parts.flatMap(({ cells }) => cells),
  objects: [],
  obstacles: parts.flatMap(({ obstacles }) => obstacles),
})

const CRACK_LANE = 0.3 // nửa bề rộng lối tim người bơi đi được trong khe
const MIN_RADIUS = 0.2

/** Quả cầu thô hơn khối đá: gọt bớt cho khỏi thò vào khe nứt và chỗ tôm */
function trimmed({ center, radius }: Obstacle, outs: KeepOut[]): Obstacle {
  const nearCrack = center.z > CRACK_Z[0] && center.z < CRACK_Z[1]
  const crackRoom = nearCrack ? Math.abs(center.x - CRACK.x) - CRACK_LANE : Infinity
  const spotRoom = Math.min(...outs.map((out) => out.center.distanceTo(center) - SPOT_REACH))
  return { center, radius: Math.min(radius, Math.min(crackRoom, spotRoom) - SWIMMER_RADIUS) }
}

export async function createCliff(site: Site, quality: Quality): Promise<WallPart> {
  const cliff: Cliff = { site, outs: keepOuts(site), shift: shiftTable(site) }
  const [panels, stones, grain] = await Promise.all([loadPanels(quality), loadStones(quality), loadGrain()])
  const parts = [buildStones(stones, cliff, quality, grain, seeded(57))]
  if (panels) parts.push(buildWall(panels, cliff, grain, seeded(23)))
  const part = joined(parts)
  return { ...part, obstacles: part.obstacles.map((obstacle) => trimmed(obstacle, cliff.outs)).filter(({ radius }) => radius > MIN_RADIUS) }
}
