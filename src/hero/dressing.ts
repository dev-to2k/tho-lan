import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadModel } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater } from '../engine/water'
import type { Quality } from '../game/types'
import { fbm, seeded } from '../world/noise'
import { buildCells, obstacleFor, solid, swaying, type Cell, type Detail } from '../world/scatter'
import type { Site } from '../world/terrain'
import { growPolyps } from './polyps'
import { createPerches, createTurf, perchMatrix, type Perch, type RockPiece } from './growth'

interface Stone {
  kind: 'hang' | 'boulder' | 'cliff' | 'rock_3' | 'rock_0'
  /** x, y so với mặt cát, z. Nhìn từ người chơi, x dương ở bên trái màn hình */
  at: [number, number, number]
  turn: [number, number, number]
  scale: [number, number, number]
}

// Khối rạn ôm lấy hang: hang phải là khe trong rạn, không phải hòn đá đứng một mình trên bãi cát
const STONES: Stone[] = [
  { kind: 'hang', at: [0, -0.02, 0], turn: [0, Math.PI, 0], scale: [1, 1, 1] },
  // tầng trên lùi dần ra sau
  { kind: 'boulder', at: [0.85, 0.72, 1.35], turn: [0.1, 0.7, 0.1], scale: [1.6, 1.9, 1.6] },
  { kind: 'boulder', at: [-0.95, 0.7, 1.5], turn: [0.1, 2.2, -0.12], scale: [1.8, 2.2, 1.7] },
  { kind: 'rock_3', at: [0.05, 0.95, 2.1], turn: [0, 1.1, 0], scale: [1.0, 0.95, 1.0] },
  // hai cánh thoải xuống cát
  { kind: 'boulder', at: [1.95, -0.25, 0.75], turn: [0, 2.7, 0.08], scale: [1.7, 2.6, 1.8] },
  { kind: 'boulder', at: [-2.0, -0.25, 0.8], turn: [0, 0.5, -0.1], scale: [1.8, 2.8, 1.8] },
  { kind: 'boulder', at: [1.55, -0.12, -0.3], turn: [0, 5.2, 0.05], scale: [0.85, 1.1, 0.85] },
  { kind: 'boulder', at: [-1.5, -0.12, -0.25], turn: [0, 3.9, 0], scale: [0.8, 1.0, 0.85] },
  { kind: 'boulder', at: [3.2, -0.25, 0.1], turn: [0, 1.0, 0], scale: [1.5, 2.4, 1.6] },
  { kind: 'boulder', at: [-3.3, -0.25, 0.3], turn: [0, 2.0, 0], scale: [1.6, 2.5, 1.5] },
  { kind: 'rock_0', at: [3.1, 0.5, 1.3], turn: [0, 0.4, 0], scale: [0.8, 0.9, 0.8] },
  { kind: 'rock_3', at: [-3.1, 0.5, 1.6], turn: [0, 3.4, 0], scale: [0.9, 0.9, 0.9] },
  // tiền cảnh hai bên, đóng khung cho cửa hang
  { kind: 'boulder', at: [2.3, -0.2, -1.55], turn: [0, 0.3, 0], scale: [0.95, 1.5, 0.95] },
  { kind: 'boulder', at: [-1.9, -0.2, -1.35], turn: [0, 2.6, 0], scale: [0.7, 1.0, 0.75] },
  // vách sau lưng
  { kind: 'cliff', at: [1.9, -0.5, 3.1], turn: [0, 3.35, 0], scale: [0.3, 0.42, 0.36] },
  { kind: 'cliff', at: [-3.2, -0.5, 3.5], turn: [0, 2.85, 0], scale: [0.34, 0.46, 0.4] },
]

/** x, z, cỡ, góc: mảng vụn san hô che đường đá cắt cát */
const HEAPS: [number, number, number, number][] = [
  [0.85, -0.25, 1.1, 0.3], [1.35, -0.75, 1.2, 1.9], [-0.9, -0.2, 1.1, 2.6], [-1.35, -0.7, 1.2, 0.9], [2.0, -1.0, 1.1, 3.0],
  [-2.1, -0.75, 1.3, 1.5], [2.7, -0.75, 1.3, 0.4], [1.75, -1.9, 1.1, 1.2], [-1.45, -1.55, 0.9, 2.2], [-2.8, -0.5, 1.3, 2.9],
]

const KINDS = ['staghorn', 'table_coral', 'plate_coral', 'brain_coral', 'sea_fan', 'tube_sponge', 'soft_coral'] as const
type Kind = (typeof KINDS)[number]
const SOFT: Kind[] = ['sea_fan', 'tube_sponge', 'soft_coral']

/** Khóm san hô cùng loài mọc sát nhau, đủ lớn để phá viền đá */
interface Thicket {
  kind: Kind
  at: [number, number, number]
  reach: number
  count: number
  spacing: number
  size: [number, number]
  /** 0 là mọc thẳng lên, 1 là vuông góc mặt đá */
  follow: number
  tints: string[]
}

// Nền nâu xám ngả vàng. Màu nhấn gom về hai chỗ: san hô mềm hồng bên phải cửa hang, quạt đỏ trên đỉnh trái
const BROWNS = ['#c4ad8c', '#b8a07c', '#b09878']
const OLIVES = ['#aaa584', '#9c977c']
const THICKETS: Thicket[] = [
  { kind: 'staghorn', at: [1.75, 0.95, 0.7], reach: 0.85, count: 30, spacing: 0.19, size: [0.5, 0.95], follow: 0.45, tints: BROWNS },
  { kind: 'staghorn', at: [-1.0, 1.55, 1.3], reach: 0.75, count: 24, spacing: 0.2, size: [0.55, 1.05], follow: 0.35, tints: ['#b3a6a8', '#a69a9e'] },
  { kind: 'staghorn', at: [2.35, 0.55, -1.6], reach: 0.6, count: 18, spacing: 0.17, size: [0.4, 0.75], follow: 0.45, tints: OLIVES },
  { kind: 'staghorn', at: [-3.3, 0.95, 0.2], reach: 0.9, count: 24, spacing: 0.22, size: [0.5, 1.1], follow: 0.4, tints: BROWNS },
  { kind: 'plate_coral', at: [-1.85, 0.6, 0.15], reach: 0.8, count: 20, spacing: 0.2, size: [0.45, 0.85], follow: 0.45, tints: ['#b89f80', '#ab9274'] },
  { kind: 'plate_coral', at: [3.0, 0.6, -0.4], reach: 0.8, count: 16, spacing: 0.22, size: [0.5, 0.95], follow: 0.45, tints: OLIVES },
  { kind: 'table_coral', at: [0.95, 1.6, 1.4], reach: 0.9, count: 4, spacing: 0.6, size: [0.8, 1.3], follow: 0.12, tints: ['#b0a078'] },
  { kind: 'table_coral', at: [-2.6, 1.3, 1.5], reach: 1.0, count: 4, spacing: 0.6, size: [0.8, 1.35], follow: 0.12, tints: ['#a8946c'] },
  { kind: 'soft_coral', at: [-1.15, 0.5, -0.1], reach: 0.5, count: 26, spacing: 0.1, size: [0.4, 0.8], follow: 0.7, tints: ['#e88fa0', '#dd8494'] },
  { kind: 'soft_coral', at: [0.15, 1.3, 0.6], reach: 0.65, count: 26, spacing: 0.13, size: [0.45, 1.0], follow: 0.5, tints: ['#b9a878', '#ad9c70'] },
  { kind: 'sea_fan', at: [0.75, 1.25, 0.75], reach: 0.55, count: 7, spacing: 0.2, size: [0.45, 0.85], follow: 0.35, tints: ['#d8452c', '#c43c2c'] },
  { kind: 'tube_sponge', at: [-0.95, 0.75, -0.1], reach: 0.45, count: 7, spacing: 0.14, size: [0.3, 0.6], follow: 0.5, tints: ['#b06aa8'] },
  { kind: 'brain_coral', at: [1.2, 0.35, -0.3], reach: 0.8, count: 6, spacing: 0.24, size: [0.16, 0.42], follow: 0.9, tints: OLIVES },
  { kind: 'brain_coral', at: [-1.6, 0.4, -0.5], reach: 0.8, count: 5, spacing: 0.24, size: [0.14, 0.38], follow: 0.9, tints: BROWNS },
]
/** phần chân chìm vào đá, tính theo cỡ */
const SINK: Record<Kind, number> = { staghorn: 0.03, table_coral: 0.03, plate_coral: 0.05, brain_coral: 0.22, sea_fan: 0.03, tube_sponge: 0.03, soft_coral: 0.04 }
/** đầu nhánh, mép phiến sáng hơn gốc */
const TIPS: Partial<Record<Kind, number>> = { staghorn: 0.9, table_coral: 0.25, plate_coral: 0.5, brain_coral: 0.1 }

interface CrustRule {
  kind: string
  count: number
  spacing: number
  size: [number, number]
  facing: [number, number]
}

// Vật bám nhỏ, màu đã nằm trong ảnh. Kích thước gốc là thật, 5 đến 12 cm
const CRUSTS: CrustRule[] = [
  // thảm rêu lẫn san hô con, phủ kín mặt đá
  { kind: 'mang_reu_a', count: 90, spacing: 0.2, size: [0.7, 1.4], facing: [-0.1, 1] },
  { kind: 'mang_reu_b', count: 90, spacing: 0.2, size: [0.7, 1.4], facing: [-0.1, 1] },
  { kind: 'mang_reu_c', count: 90, spacing: 0.2, size: [0.7, 1.4], facing: [-0.1, 1] },
  { kind: 'hai_mien_cam_a', count: 34, spacing: 0.1, size: [0.8, 2.2], facing: [-1, 0.15] },
  { kind: 'hai_mien_cam_b', count: 30, spacing: 0.08, size: [0.7, 1.8], facing: [-1, 0.15] },
  { kind: 'hai_tieu', count: 30, spacing: 0.05, size: [0.8, 1.7], facing: [-0.6, 0.5] },
  { kind: 'san_ho_coc', count: 46, spacing: 0.06, size: [0.8, 1.7], facing: [-1, 0.1] },
  { kind: 'giun_quat', count: 14, spacing: 0.1, size: [0.8, 1.6], facing: [0, 1] },
  { kind: 'tao_voi_a', count: 40, spacing: 0.07, size: [0.7, 1.5], facing: [-0.2, 1] },
  { kind: 'tao_voi_b', count: 40, spacing: 0.06, size: [0.7, 1.5], facing: [-0.2, 1] },
  { kind: 'bo_tao', count: 260, spacing: 0.06, size: [1, 2.6], facing: [-0.1, 1] },
]

// ảnh thảm rêu để sáng trung tính: nhuộm tối, ngả nâu cho tiệp nền đá
const MAT_TINTS = ['#a08a68', '#8f8a60', '#96766a'].map((hex) => new THREE.Color(hex))

const DETAIL: Record<Quality, Detail> = {
  low: { near: 2, middle: 6, reach: 60 },
  medium: { near: 2.5, middle: 7, reach: 60 },
  high: { near: 2, middle: 8, reach: 80 },
}
const LAYOUT_SEEDS = [7, 41]
const TURF: Record<Quality, number> = { low: 2000, medium: 4000, high: 5000 }

/** Màu của khóm, lệch sáng tối một chút giữa các cây; nâng sáng vì texture gốc tối */
function tintOf(tints: string[], random: () => number) {
  const color = new THREE.Color(tints[Math.floor(random() * tints.length)])
  const strongest = Math.max(color.r, color.g, color.b)
  return color.multiplyScalar(((0.85 + random() * 0.35) * 1.45) / strongest)
}

const materialsOf = (cells: Cell[]) =>
  new Set(cells.flatMap(({ levels }) => levels.flat().map((mesh) => mesh.material as THREE.Material)))

/** Mọc thành đám: mỗi loài có vùng riêng, chỗ rậm chỗ thưa */
const inPatch = ({ point }: Perch, species: number, share: number) =>
  fbm(point.x * 0.9 + species * 7.3, point.z * 0.9 + point.y * 0.8 + species * 3.1, 2) > share

/** Lưới nhẹ của một node, đã nướng mọi phép biến đổi vào đỉnh */
function bakedGeometry(root: THREE.Object3D, name: string) {
  const node = root.getObjectByName(`${name}_lod1`) ?? root.getObjectByName(name)!
  node.updateWorldMatrix(true, true)
  let baked: THREE.BufferGeometry | undefined
  node.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.isMesh) baked ??= mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
  })
  return baked!
}

/** Lưng rạn không ai thấy, trong lòng hang thì tối: không mọc gì ở đó */
function isSeen({ point, normal }: Perch) {
  const insideDen = Math.abs(point.x) < 0.66 && point.y < 0.6 && point.z > 0.16
  const buried = point.y < 0.03
  const behind = normal.z > 0.55 || point.z > 4.2
  return !insideDen && !buried && !behind
}

/** Cửa hang phải trống để thấy tôm */
const coversMouth = ({ point }: Perch, size: number) => Math.abs(point.x) < 0.5 + size && point.y < 0.5 + size && point.z < 0.6

/** Sỏi và mảnh san hô gãy dồn vào chân đá, thưa dần ra bãi cát */
function rubble(random: () => number, count: number) {
  const stones: THREE.Matrix4[] = []
  const branches: THREE.Matrix4[] = []
  const turn = new THREE.Quaternion()
  while (stones.length + branches.length < count) {
    const x = (random() - 0.5) * 6
    const z = -2.2 + random() * 2.8
    const wall = Math.abs(Math.abs(x) - 0.85)
    const lane = Math.abs(x) < 0.45 && z < 0.5
    const clump = fbm(x * 1.4 + 5, z * 1.4, 2) + 0.5
    if (random() > Math.exp(-wall * 1.8) * (0.25 + clump) || lane) continue
    const isBranch = random() < 0.4
    const size = isBranch ? 0.05 + random() * 0.08 : 0.008 + random() ** 3 * 0.1
    turn.setFromEuler(new THREE.Euler(isBranch ? 1.5 : random(), random() * 6.28, random(), 'YXZ'))
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, -size * 0.12, z), turn, new THREE.Vector3(size, size, size))
    if (isBranch) branches.push(matrix)
    else stones.push(matrix)
  }
  return { stones, branches }
}

const ROCK_FILES = { boulder: 'env/rock/rock_boulder_05', cliff: 'env/rock/rock_cliff_02' }

/** Gắn bản nhẹ `<name>_lod<level>` vào root, mượn vật liệu của bản gần */
function addLighterLevel(root: THREE.Object3D, name: string, far: THREE.Object3D, level: number) {
  const source = far.getObjectByName(`${name}_lod${level}`) as THREE.Mesh | undefined
  const near = root.getObjectByName(name)
  if (!source || !near) return
  let material: THREE.Material | undefined
  near.traverse((child) => (material ??= (child as THREE.Mesh).material as THREE.Material | undefined))
  const light = new THREE.Mesh(source.geometry, material)
  light.name = source.name
  root.add(light)
}

/** Máy yếu: bỏ bản nặng nhất, mỗi bản lùi xuống một bậc; dáng, màu và chỗ mọc giữ y như máy mạnh */
function dropHeaviest(root: THREE.Object3D, name: string) {
  const levels = [root.getObjectByName(name), ...[1, 2, 3].map((level) => root.getObjectByName(`${name}_lod${level}`))].filter((node) => node !== undefined)
  if (levels.length < 2) return
  levels.forEach((node, i) => {
    if (i === 0) node.name = `${name}_unused`
    else node.name = i === 1 ? name : `${name}_lod${i - 1}`
  })
}

/** Đá quét nằm ở hai file lod0 và lod1, gom về một root */
async function loadScan(name: keyof typeof ROCK_FILES) {
  const root = new THREE.Group()
  const files = await Promise.all([0, 1].map((level) => loadModel(`${ROCK_FILES[name]}_lod${level}.glb`)))
  files.forEach(({ scene }, level) => {
    scene.name = level === 0 ? name : `${name}_lod1`
    root.add(scene)
  })
  return root
}

/** Đội mô hình đặt tên _LOD0/1/2, buildCells tìm theo <tên>, <tên>_lod1, <tên>_lod2 */
async function loadSet(path: string) {
  const { scene } = await loadModel(path)
  scene.traverse((node) => (node.name = node.name.replace('_LOD0', '').replace('_LOD', '_lod')))
  return scene
}

/** Loài đã có model mới do đội mô hình dựng: file và tên node */
const REMADE: Partial<Record<Kind, [string, string]>> = {
  brain_coral: ['hero/san-ho-nao.glb', 'san-ho-nao'],
  table_coral: ['hero/san-ho-ban.glb', 'san_ho_ban'],
}

async function loadCoral(kind: Kind) {
  const remade = REMADE[kind]
  if (!remade) return (await loadModel(`env/coral/${kind}.glb`)).scene
  const [file, node] = remade
  const scene = await loadSet(file)
  scene.traverse((child) => (child.name = child.name.replace(node, kind)))
  return scene
}

/** Mảnh nhánh san hô gãy: que ba nhánh vài chục tam giác, nhỏ nên không cần hơn */
function twigGeometry() {
  const stick = (length: number, thick: number) => new THREE.CylinderGeometry(thick * 0.55, thick, length, 5, 1).translate(0, length / 2, 0)
  return mergeGeometries([stick(1, 0.1), stick(0.45, 0.08).rotateZ(0.8).translate(0, 0.4, 0), stick(0.35, 0.07).rotateZ(-0.9).translate(0, 0.62, 0)])
}

function createTwigs(matrices: THREE.Matrix4[], material: THREE.Material, random: () => number) {
  const mesh = new THREE.InstancedMesh(twigGeometry(), material, matrices.length)
  matrices.forEach((matrix, i) => {
    mesh.setMatrixAt(i, matrix)
    mesh.setColorAt(i, new THREE.Color().setScalar(0.55 + random() * 0.6))
  })
  mesh.receiveShadow = true
  return mesh
}

/** Mọi thứ của một khối rạn, trong hệ toạ độ riêng: gốc giữa cửa hang, cửa nhìn về -Z, mặt cát ở y = 0 */
interface Layout {
  /** cùng thứ tự với THICKETS */
  thickets: THREE.Matrix4[][]
  crusts: { matrices: THREE.Matrix4[]; kind: string }[]
  turf: Perch[]
  rubble: ReturnType<typeof rubble>
}

const stoneMatrix = ({ at, turn, scale }: Stone) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, 'YXZ')), new THREE.Vector3(...scale))

const isMatKind = (kind: string) => kind.startsWith('mang_reu')
const isCarpet = (kind: string) => kind === 'bo_tao' || isMatKind(kind)

function planLayout(pieces: RockPiece[], quality: Quality, seed: number): Layout {
  const random = seeded(seed)
  const perches = createPerches(pieces, random)
  const faces = ({ normal }: Perch, [low, high]: [number, number]) => normal.y >= low && normal.y <= high
  const thickets = THICKETS.map(({ kind, at, reach, count, spacing, size: [small, large], follow }) => {
    const center = new THREE.Vector3(...at)
    const edge = (perch: Perch) => perch.point.distanceTo(center) / reach
    const spots = perches(count, spacing, (perch) => edge(perch) < 1 && isSeen(perch) && !coversMouth(perch, large * 0.3) && perch.normal.y > -0.25, 600)
    // giữa khóm cao, ra mép thấp dần
    return spots.map((perch) => perchMatrix(perch, (small + random() * (large - small)) * (1.1 - 0.45 * edge(perch) ** 2), random() * 6.28, follow, SINK[kind]))
  })
  const crusts = CRUSTS.map(({ kind, count, spacing, size: [small, large], facing }, i) => {
    const spots = perches(count, spacing, (perch) => isSeen(perch) && perch.point.z < 1.8 && faces(perch, facing) && inPatch(perch, seed + 20 + i, isCarpet(kind) ? -0.3 : 0.08))
    return { kind, matrices: spots.map((perch) => perchMatrix(perch, small + random() ** 2 * (large - small), random() * 6.28, 0.9, 0.004)) }
  })
  const turf = perches(TURF[quality], 0.025, (perch) => isSeen(perch) && perch.normal.y > -0.5 && fbm(perch.point.x * 2, perch.point.z * 2 + perch.point.y, 2) > -0.2)
  return { thickets, crusts, turf, rubble: rubble(random, 420) }
}

/** Đặt vật nhỏ xuống đúng mặt cát ở chỗ thật của nó */
function settle(site: Site, place: THREE.Matrix4, local: THREE.Matrix4) {
  const matrix = place.clone().multiply(local)
  const [x, , z] = matrix.elements.slice(12, 15)
  matrix.elements[13] = site.height(x, z) + local.elements[13]
  return matrix
}

export interface Dressing {
  cells: Cell[]
  /** rêu và mảnh vụn của từng khối, chỉ hiện khi lại gần */
  small: { meshes: THREE.Object3D[]; center: THREE.Vector3 }[]
  rockMaterials: THREE.Material[]
  obstacles: Obstacle[]
}

/** Dựng khối rạn có hang tôm ở mỗi chỗ trong places */
export async function createDressing(site: Site, quality: Quality, places: THREE.Matrix4[]): Promise<Dressing> {
  const detail = DETAIL[quality]
  const [boulder, cliff, hang, crusts, debris, mats, oldRocks, far, lighter, ...corals] = await Promise.all([
    loadScan('boulder'),
    loadScan('cliff'),
    loadSet('hero/hang.glb'),
    loadSet('hero/vat-bam.glb'),
    loadSet('hero/vun.glb'),
    loadSet('hero/mang-reu.glb'),
    loadModel('env/rocks.glb'),
    loadModel('env/reef_far.glb'),
    loadModel('hero/reef-lod.glb'),
    ...KINDS.map(loadCoral),
  ])
  const roots = { hang, boulder, cliff, rock_3: oldRocks.scene, rock_0: oldRocks.scene }
  addLighterLevel(boulder, 'boulder', far.scene, 2)
  CRUSTS.forEach(({ kind }) => addLighterLevel(isMatKind(kind) ? mats : crusts, kind, lighter.scene, 2))
  KINDS.forEach((kind, i) => {
    if (REMADE[kind]) return
    addLighterLevel(corals[i], kind, far.scene, 2)
    addLighterLevel(corals[i], kind, lighter.scene, 3)
  })
  // đo mặt đá trước khi bỏ bản nặng, để san hô mọc đúng một chỗ trên mọi máy
  const surfaces = new Map(STONES.map(({ kind }) => [kind, bakedGeometry(roots[kind], kind)]))
  if (quality === 'low') {
    KINDS.forEach((kind, i) => dropHeaviest(corals[i], kind))
    CRUSTS.forEach(({ kind }) => dropHeaviest(isMatKind(kind) ? mats : crusts, kind))
    Object.entries({ hang, boulder, cliff }).forEach(([name, root]) => dropHeaviest(root, name))
    ;['rock_3', 'rock_0', 'rock_5'].forEach((name) => dropHeaviest(oldRocks.scene, name))
    dropHeaviest(hang, 'hang_tao')
    dropHeaviest(debris, 'vun')
  }
  const rockMaterials = new Set<THREE.Material>()
  const keepRock = (material: THREE.MeshStandardMaterial) => {
    const ready = solid(material)
    rockMaterials.add(ready)
    return ready
  }
  const everywhere = (locals: THREE.Matrix4[]) => places.flatMap((place) => locals.map((local) => place.clone().multiply(local)))

  const cells: Cell[] = []
  const pieces: RockPiece[] = []
  const obstacles: Obstacle[] = []
  for (const kind of new Set(STONES.map((stone) => stone.kind))) {
    const locals = STONES.filter((stone) => stone.kind === kind).map(stoneMatrix)
    const matrices = everywhere(locals)
    cells.push(...buildCells(roots[kind], kind, matrices, keepRock, undefined, { near: 3, middle: 40, reach: 90 }))
    const geometry = surfaces.get(kind)!
    locals.forEach((matrix) => pieces.push({ geometry, matrix }))
    const node = roots[kind].getObjectByName(kind)!
    if (kind !== 'hang') obstacles.push(...matrices.flatMap((matrix) => obstacleFor(node, matrix)))
  }
  // thân hang ở phía sau cửa
  places.forEach((place) => obstacles.push({ center: new THREE.Vector3(0, 0.45, 1).applyMatrix4(place), radius: 0.8 }))

  const moss = stoneMatrix(STONES.find((stone) => stone.kind === 'hang')!)
  cells.push(...buildCells(hang, 'hang_tao', everywhere([moss]), solid, undefined, { near: 1.5, middle: 20, reach: 90, shadow: false }))

  // hai kiểu mọc xen kẽ để các khối không giống hệt nhau
  const layouts = LAYOUT_SEEDS.slice(0, places.length).map((seed) => planLayout(pieces, quality, seed))
  const layoutOf = (i: number) => layouts[i % layouts.length]
  const random = seeded(7)
  KINDS.forEach((kind, i) => {
    const root = corals[i]
    const { max } = new THREE.Box3().setFromObject(root.getObjectByName(kind)!)
    const colonies = places.flatMap((place, p) =>
      THICKETS.flatMap((thicket, k) => {
        if (thicket.kind !== kind) return []
        return layoutOf(p).thickets[k].map((local) => ({ matrix: place.clone().multiply(local), color: tintOf(thicket.tints, random) }))
      }),
    )
    const prepare = SOFT.includes(kind) ? swaying(0.05, '_sway', `hero-${kind}`) : solid
    const coral = buildCells(root, kind, colonies.map(({ matrix }) => matrix), prepare, random, detail)
    // mỗi khóm một màu, không để buildCells bốc màu ngẫu nhiên
    coral.forEach(({ items }) => items.forEach((item, k) => (item.color = colonies[k].color)))
    if (quality !== 'low') materialsOf(coral).forEach((material) => growPolyps(material, max.y, TIPS[kind] ?? 0))
    cells.push(...coral)
  })
  CRUSTS.forEach(({ kind }, i) => {
    const matrices = places.flatMap((place, k) => layoutOf(k).crusts[i].matrices.map((local) => place.clone().multiply(local)))
    const isMat = isMatKind(kind)
    cells.push(...buildCells(isMat ? mats : crusts, kind, matrices, solid, isMat ? random : undefined, { palette: MAT_TINTS, near: 5, middle: 14, reach: 130, shadow: false }))
  })

  const heaps = HEAPS.map(([x, z, size, yaw]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, -0.005, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(size, size, size)),
  )
  cells.push(...buildCells(debris, 'vun', places.flatMap((place) => heaps.map((local) => settle(site, place, local))), solid, undefined, { near: 2.5, middle: 30, reach: 90, shadow: false }))
  const pebbles = places.flatMap((place, k) => layoutOf(k).rubble.stones.map((local) => settle(site, place, local)))
  cells.push(...buildCells(oldRocks.scene, 'rock_5', pebbles, keepRock, undefined, { near: 0, middle: 90, reach: 120, shadow: false }))

  const tufts = layouts.map((layout) => createTurf(layout.turf, random))
  const twigMaterial = underwater(new THREE.MeshStandardMaterial({ color: '#b9ad92', roughness: 0.9 }))
  const small = places.map((place, k) => {
    const turf = tufts[k % tufts.length].clone()
    turf.applyMatrix4(place)
    const twigs = createTwigs(layoutOf(k).rubble.branches.map((local) => settle(site, place, local)), twigMaterial, random)
    return { meshes: [turf, twigs], center: new THREE.Vector3().setFromMatrixPosition(place) }
  })
  return { cells, small, rockMaterials: [...rockMaterials], obstacles }
}
