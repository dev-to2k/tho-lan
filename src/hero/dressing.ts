import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadModel } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater } from '../engine/water'
import type { Quality } from '../game/types'
import { fbm, seeded } from '../world/noise'
import { createPebbles, dropHeaviest, hasOwnFar, loadCoral, loadSet } from '../world/reefModels'
import { flows, PLANTS, type Plant } from '../world/flow'
import { cullInstances } from '../world/patches'
import { bending, buildCells, obstacleFor, solid, type Cell, type Detail } from '../world/scatter'
import type { Site } from '../world/terrain'
import { growPolyps } from './polyps'
import { growRelief } from './skin'
import { createPerches, createTurf, perchMatrix, type Perch, type RockPiece } from './growth'

interface Stone {
  kind: 'hang' | 'tang_a'
  /** x, y so với mặt cát, z. Nhìn từ người chơi, x dương ở bên trái màn hình */
  at: [number, number, number]
  turn: [number, number, number]
  scale: [number, number, number]
}

// Khối rạn ôm lấy hang: hang phải là khe trong rạn, không phải hòn đá đứng một mình trên bãi cát
const STONES: Stone[] = [
  { kind: 'hang', at: [0, -0.02, 0], turn: [0, Math.PI, 0], scale: [1, 1, 1] },
  // tầng trên lùi dần ra sau
  { kind: 'tang_a', at: [0.85, 0.72, 1.35], turn: [0.1, 0.7, 0.1], scale: [1.01, 0.95, 0.73] },
  { kind: 'tang_a', at: [-0.95, 0.7, 1.5], turn: [0.1, 2.2, -0.12], scale: [1.14, 1.10, 0.78] },
  { kind: 'tang_a', at: [0.05, 0.95, 2.1], turn: [0, 1.1, 0], scale: [0.79, 1.00, 0.91] },
  // hai cánh thoải xuống cát
  { kind: 'tang_a', at: [1.95, -0.25, 0.75], turn: [0, 2.7, 0.08], scale: [1.08, 1.30, 0.82] },
  { kind: 'tang_a', at: [-2.0, -0.25, 0.8], turn: [0, 0.5, -0.1], scale: [1.14, 1.40, 0.82] },
  { kind: 'tang_a', at: [1.55, -0.12, -0.3], turn: [0, 5.2, 0.05], scale: [0.54, 0.55, 0.39] },
  { kind: 'tang_a', at: [-1.5, -0.12, -0.25], turn: [0, 3.9, 0], scale: [0.51, 0.50, 0.39] },
  { kind: 'tang_a', at: [3.2, -0.25, 0.1], turn: [0, 1.0, 0], scale: [0.95, 1.20, 0.73] },
  { kind: 'tang_a', at: [-3.3, -0.25, 0.3], turn: [0, 2.0, 0], scale: [1.01, 1.25, 0.68] },
  { kind: 'tang_a', at: [3.1, -0.1, 1.3], turn: [0, 0.4, 0], scale: [0.53, 1.30, 0.87] },
  { kind: 'tang_a', at: [-3.1, -0.25, 1.6], turn: [0, 3.4, 0], scale: [0.82, 1.70, 0.85] },
  // tiền cảnh hai bên, đóng khung cho cửa hang
  { kind: 'tang_a', at: [2.3, -0.2, -1.55], turn: [0, 0.3, 0], scale: [0.60, 0.75, 0.43] },
  { kind: 'tang_a', at: [-1.9, -0.2, -1.35], turn: [0, 2.6, 0], scale: [0.45, 0.50, 0.34] },
  // vách sau lưng
  { kind: 'tang_a', at: [1.7, -0.3, 2.7], turn: [0, 3.35, 0], scale: [1.63, 1.75, 1.14] },
  { kind: 'tang_a', at: [-1.9, -0.3, 2.9], turn: [0, 2.85, 0], scale: [1.63, 1.85, 1.14] },
  { kind: 'tang_a', at: [-0.1, -0.35, 3.0], turn: [0, 0.9, 0], scale: [1.12, 1.50, 0.91] },
  // đá đổ dưới chân lưng rạn, phá dáng hộp
  { kind: 'tang_a', at: [0.8, -0.35, 4.1], turn: [0, 1.7, 0.1], scale: [0.8, 0.75, 0.7] },
  { kind: 'tang_a', at: [-1.3, -0.35, 4.4], turn: [0.08, 4.4, 0], scale: [0.9, 0.6, 0.75] },
  { kind: 'tang_a', at: [-3.0, -0.3, 3.3], turn: [0, 2.4, 0.1], scale: [0.8, 1.05, 0.8] },
  { kind: 'tang_a', at: [3.0, -0.3, 3.1], turn: [0.1, 5.6, 0], scale: [0.85, 1.0, 0.8] },
]

/** x, z, cỡ, góc: mảng vụn san hô che đường đá cắt cát */
const HEAPS: [number, number, number, number][] = [
  [0.85, -0.25, 1.1, 0.3], [1.35, -0.75, 1.2, 1.9], [-0.9, -0.2, 1.1, 2.6], [-1.35, -0.7, 1.2, 0.9], [2.0, -1.0, 1.1, 3.0],
  [-2.1, -0.75, 1.3, 1.5], [2.7, -0.75, 1.3, 0.4], [1.75, -1.9, 1.1, 1.2], [-1.45, -1.55, 0.9, 2.2], [-2.8, -0.5, 1.3, 2.9],
]

const KINDS = ['staghorn', 'table_coral', 'plate_coral', 'brain_coral', 'sea_fan', 'tube_sponge', 'soft_coral', 'soft_mound', 'anemone'] as const
type Kind = (typeof KINDS)[number]
/** Loài mềm uốn theo dòng chảy của vùng rạn; xúc tu hải quỳ mềm như san hô mềm */
const BENDS: Partial<Record<Kind, Plant>> = { sea_fan: PLANTS.sea_fan, tube_sponge: PLANTS.tube_sponge, soft_coral: PLANTS.soft_coral, soft_mound: PLANTS.soft_coral, anemone: PLANTS.soft_coral }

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
// vài khóm san hô cành khác màu, để đường chân trời không chỉ toàn nâu vàng
const ROSES = ['#d09a92', '#c48c88']
const LILACS = ['#a492d2', '#9a8cc6']
const THICKETS: Thicket[] = [
  // san hô cành phủ vai và đỉnh khối, mỗi mảng một sắc nâu hoặc ô liu
  { kind: 'staghorn', at: [1.75, 0.95, 0.7], reach: 0.95, count: 46, spacing: 0.16, size: [0.5, 0.95], follow: 0.45, tints: BROWNS },
  { kind: 'staghorn', at: [-1.0, 1.55, 1.3], reach: 0.95, count: 44, spacing: 0.17, size: [0.55, 1.05], follow: 0.35, tints: LILACS },
  { kind: 'staghorn', at: [2.35, 0.55, -1.6], reach: 0.6, count: 22, spacing: 0.16, size: [0.4, 0.75], follow: 0.45, tints: ROSES },
  { kind: 'staghorn', at: [-3.3, 0.95, 0.2], reach: 1.1, count: 44, spacing: 0.18, size: [0.5, 1.1], follow: 0.4, tints: LILACS },
  { kind: 'staghorn', at: [3.3, 1.0, 0.9], reach: 1.1, count: 24, spacing: 0.18, size: [0.5, 1.05], follow: 0.4, tints: OLIVES },
  { kind: 'staghorn', at: [0.2, 1.75, 2.2], reach: 1.1, count: 40, spacing: 0.19, size: [0.55, 1.1], follow: 0.35, tints: ROSES },
  { kind: 'staghorn', at: [-2.2, 1.2, 1.9], reach: 1.0, count: 36, spacing: 0.19, size: [0.5, 1.0], follow: 0.35, tints: OLIVES },
  // lưng khối, chỗ người chơi bơi vòng ra sau
  { kind: 'staghorn', at: [1.9, 1.3, 3.0], reach: 1.0, count: 30, spacing: 0.2, size: [0.5, 1.0], follow: 0.4, tints: BROWNS },
  { kind: 'staghorn', at: [-0.8, 0.6, 4.3], reach: 1.0, count: 26, spacing: 0.18, size: [0.45, 0.95], follow: 0.5, tints: ROSES },
  { kind: 'staghorn', at: [3.0, 0.7, 3.1], reach: 0.9, count: 24, spacing: 0.18, size: [0.45, 0.9], follow: 0.5, tints: LILACS },
  { kind: 'soft_coral', at: [0.5, 0.75, 4.1], reach: 0.8, count: 14, spacing: 0.15, size: [0.4, 0.8], follow: 0.6, tints: ['#e88fa0', '#dd8494'] },
  { kind: 'sea_fan', at: [-2.5, 0.9, 3.6], reach: 0.8, count: 6, spacing: 0.25, size: [0.5, 0.9], follow: 0.4, tints: ['#8d6fb5', '#7f62a8'] },
  { kind: 'plate_coral', at: [-1.9, 1.3, 3.2], reach: 1.0, count: 7, spacing: 0.4, size: [0.5, 0.95], follow: 0.3, tints: OLIVES },
  { kind: 'plate_coral', at: [-2.25, 0.65, 0.2], reach: 0.7, count: 6, spacing: 0.34, size: [0.45, 0.9], follow: 0.35, tints: ['#b89f80', '#ab9274'] },
  { kind: 'plate_coral', at: [3.1, 0.95, 0], reach: 0.8, count: 6, spacing: 0.36, size: [0.45, 0.85], follow: 0.2, tints: OLIVES },
  { kind: 'table_coral', at: [0.95, 1.6, 1.4], reach: 0.9, count: 4, spacing: 0.6, size: [0.8, 1.3], follow: 0.06, tints: ['#b0a078'] },
  { kind: 'table_coral', at: [-2.6, 1.3, 1.5], reach: 1.0, count: 4, spacing: 0.6, size: [0.8, 1.35], follow: 0.06, tints: ['#a8946c'] },
  { kind: 'soft_coral', at: [-1.15, 0.5, -0.1], reach: 0.42, count: 18, spacing: 0.1, size: [0.35, 0.65], follow: 0.7, tints: ['#e88fa0', '#dd8494'] },
  { kind: 'soft_mound', at: [0.15, 1.3, 0.6], reach: 0.65, count: 26, spacing: 0.13, size: [0.45, 1.0], follow: 0.5, tints: ['#b9a878', '#ad9c70'] },
  { kind: 'sea_fan', at: [0.75, 1.25, 0.75], reach: 0.55, count: 7, spacing: 0.2, size: [0.45, 0.85], follow: 0.35, tints: ['#b3483a', '#9c4238'] },
  { kind: 'tube_sponge', at: [-0.95, 0.75, -0.1], reach: 0.45, count: 7, spacing: 0.14, size: [0.3, 0.6], follow: 0.2, tints: ['#b06aa8'] },
  { kind: 'anemone', at: [1.15, 0.55, -0.25], reach: 0.4, count: 2, spacing: 0.35, size: [0.55, 0.8], follow: 0.6, tints: ['#d8c49a'] },
  { kind: 'brain_coral', at: [1.2, 0.35, -0.3], reach: 0.8, count: 6, spacing: 0.24, size: [0.14, 0.32], follow: 0.95, tints: OLIVES },
  { kind: 'brain_coral', at: [-1.6, 0.4, -0.5], reach: 0.8, count: 5, spacing: 0.24, size: [0.14, 0.32], follow: 0.95, tints: BROWNS },
  // sườn phải: loài khác chen giữa sừng hươu
  { kind: 'soft_coral', at: [3.0, 0.7, 2.0], reach: 1.1, count: 20, spacing: 0.15, size: [0.45, 0.85], follow: 0.6, tints: ['#e88fa0', '#dd8494'] },
  { kind: 'brain_coral', at: [3.3, 0.8, 0.8], reach: 1.1, count: 7, spacing: 0.3, size: [0.25, 0.5], follow: 0.9, tints: OLIVES },
  { kind: 'plate_coral', at: [2.0, 1.0, 0.9], reach: 0.7, count: 4, spacing: 0.36, size: [0.4, 0.7], follow: 0.35, tints: ['#b89f80', '#ab9274'] },
  // che mũi đá bên sườn phải
  { kind: 'staghorn', at: [3.75, 0.4, -0.3], reach: 0.7, count: 16, spacing: 0.17, size: [0.45, 0.8], follow: 0.5, tints: OLIVES },
  { kind: 'plate_coral', at: [3.5, 0.6, -0.2], reach: 0.9, count: 6, spacing: 0.34, size: [0.4, 0.75], follow: 0.3, tints: ['#b89f80', '#ab9274'] },
]
/** phần chân chìm vào đá, tính theo cỡ */
const SINK: Record<Kind, number> = { staghorn: 0.07, table_coral: 0.03, plate_coral: 0.05, brain_coral: 0.35, sea_fan: 0.03, tube_sponge: 0.03, soft_coral: 0.1, soft_mound: 0.07, anemone: 0.06 }
/** san hô bẹt: bản nhẹ nhất chỉ hợp khi ở xa, tới gần là lộ mảng */
const FLAT: Kind[] = ['table_coral', 'plate_coral']
/** ôm sát đá: chân tối hẳn để không như đặt lên */
const CLINGING: Kind[] = ['soft_coral', 'soft_mound', 'tube_sponge', 'brain_coral']
/** đầu nhánh, mép phiến sáng hơn gốc */
const TIPS: Partial<Record<Kind, number>> = { staghorn: 1.7, table_coral: 0.25, plate_coral: 0.5, brain_coral: 0.1 }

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
  { kind: 'mang_reu_a', count: 130, spacing: 0.16, size: [0.35, 0.75], facing: [0.3, 1] },
  { kind: 'mang_reu_b', count: 130, spacing: 0.16, size: [0.35, 0.75], facing: [0.3, 1] },
  { kind: 'mang_reu_c', count: 130, spacing: 0.16, size: [0.35, 0.75], facing: [0.3, 1] },
  { kind: 'hai_mien_cam_a', count: 34, spacing: 0.1, size: [0.7, 1.6], facing: [-1, 0.15] },
  { kind: 'hai_mien_cam_b', count: 30, spacing: 0.08, size: [0.7, 1.4], facing: [-1, 0.15] },
  { kind: 'hai_tieu', count: 30, spacing: 0.05, size: [0.8, 1.7], facing: [-0.6, 0.5] },
  { kind: 'san_ho_coc', count: 46, spacing: 0.06, size: [0.8, 1.7], facing: [-1, 0.1] },
  { kind: 'giun_quat', count: 14, spacing: 0.1, size: [0.8, 1.6], facing: [0, 1] },
  { kind: 'bo_tao', count: 260, spacing: 0.06, size: [1, 2.6], facing: [-0.1, 1] },
]

// ảnh thảm rêu để sáng trung tính: nhuộm tối, ngả nâu cho tiệp nền đá
const MAT_TINTS = ['#a08a68', '#8f8a60', '#96766a'].map((hex) => new THREE.Color(hex))

const DETAIL: Record<Quality, Detail> = {
  low: { near: 2, middle: 6, reach: 50, shadowReach: 6 },
  medium: { near: 2, middle: 6, reach: 60, shadowReach: 8 },
  high: { near: 2, middle: 6, reach: 80 },
}
// Khoảng đổi mức tính theo bán kính vật: vật bám bán kính 8 cm muốn nét tới 1 m thì near là 12, mức hai tới 4 m thì middle là 50
const LEAF_DETAIL = { light: { near: 12, middle: 30 }, full: { near: 10, middle: 36 } }
const MAT_DETAIL = { light: { near: 9, middle: 22 }, full: { near: 5, middle: 20 } }
/** San hô não chỉ to bằng nắm tay, lấy mức chung thì đứng sát vẫn lộ mảng */
const BRAIN_DETAIL = { near: 7, middle: 30 }
/** Tán rộng cả mét, viền là thứ thấy rõ nhất */
const TABLE_DETAIL = { light: { near: 4, middle: 14 }, full: { near: 1.2, middle: 7 } }
const LAYOUT_SEEDS = [7, 41, 89]
/** Rêu chia ô ngần này mét để bỏ ô ngoài khung hình */
const TURF_PATCH = 0.5
const TURF: Record<Quality, number> = { low: 600, medium: 900, high: 3400 }

/** Màu của khóm, lệch sáng tối một chút giữa các cây; nâng sáng vì texture gốc tối */
function tintOf(tints: string[], random: () => number) {
  const color = new THREE.Color(tints[Math.floor(random() * tints.length)])
  const strongest = Math.max(color.r, color.g, color.b)
  const lift = random()
  // sắc lệch lấy từ chính lift, gọi random() thêm một lần là cả bố cục rạn đổi theo
  color.offsetHSL((((lift * 7) % 1) - 0.5) * 0.05, 0, 0)
  return color.multiplyScalar(((0.9 + lift * 0.25) * 1.45) / strongest)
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

/** Trong lòng hang thì tối, không mọc gì ở đó */
function isSeen({ point }: Perch) {
  const insideDen = Math.abs(point.x) < 0.66 && point.y < 0.6 && point.z > 0.16
  const buried = point.y < 0.03
  const behind = point.z > 5.2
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
    const isBranch = random() < 0.15
    const size = isBranch ? 0.05 + random() * 0.08 : 0.008 + random() ** 3 * 0.1
    turn.setFromEuler(new THREE.Euler(isBranch ? 1.5 : random(), random() * 6.28, random(), 'YXZ'))
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, -size * 0.12, z), turn, new THREE.Vector3(size, size, size))
    if (isBranch) branches.push(matrix)
    else stones.push(matrix)
  }
  return { stones, branches }
}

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

/** Mảnh nhánh san hô gãy: que ba nhánh 18 tam giác, dài 5-13 cm nên không cần hơn */
function twigGeometry() {
  const stick = (length: number, thick: number) => new THREE.CylinderGeometry(thick * 0.55, thick, length, 3, 1, true).translate(0, length / 2, 0)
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

/** Các món gần giống nhau dùng chung một lưới để vẽ một lượt, chỗ mọc vẫn y nguyên */
const LOOKALIKES: Record<'light' | 'full', Record<string, string>> = {
  light: { mang_reu_b: 'mang_reu_a', mang_reu_c: 'mang_reu_a', hai_mien_cam_b: 'hai_mien_cam_a' },
  full: { mang_reu_c: 'mang_reu_a' },
}

/** San hô mềm hồng: lưới cũ sần và méo đẹp hơn khi đủ tam giác, lưới mới đẹp hơn ở bản nhẹ */
const shapeOf = (kind: Kind, light: boolean): Kind => (kind === 'soft_coral' && light ? 'soft_mound' : kind)

const isMatKind = (kind: string) => kind.startsWith('mang_reu')
const isCarpet = (kind: string) => kind === 'bo_tao' || isMatKind(kind)

/** Bán kính của mảng bám ở cỡ 1, mét */
const CARPET_REACH = { mat: 0.22, leaf: 0.07 }

/** Trải mảng theo mặt phẳng trung bình của đá bên dưới, hơi chìm để mép không hở. Đá gồ ghề quá hoặc hụt một bên thì không trải */
function layFlat({ point, normal }: Perch, reach: number, dust: Perch[]): Perch | undefined {
  const under = dust.filter((other) => other.point.distanceTo(point) < reach && other.normal.dot(normal) > 0.2)
  if (under.length < 3) return { point, normal }
  const middle = under.reduce((sum, other) => sum.add(other.point), new THREE.Vector3()).divideScalar(under.length)
  // sát mép đá, điểm đỡ dồn về một bên: trải ra là chìa nửa mảng vào nước
  if (middle.distanceTo(point) > reach * 0.25) return undefined
  const facing = under.reduce((sum, other) => sum.add(other.normal), normal.clone()).normalize()
  const heights = under.map((other) => other.point.clone().sub(point).dot(facing))
  const level = heights.reduce((sum, height) => sum + height, 0) / heights.length
  const rough = Math.max(...heights.map((height) => Math.abs(height - level)))
  return rough < reach * 0.45 ? { point: point.clone().addScaledVector(facing, level - reach * 0.06), normal: facing } : undefined
}

function planLayout(pieces: RockPiece[], quality: Quality, seed: number): Layout {
  const random = seeded(seed)
  const perches = createPerches(pieces, random)
  const dust = perches(6000, 0.03, isSeen)
  const faces = ({ normal }: Perch, [low, high]: [number, number]) => normal.y >= low && normal.y <= high
  const thickets = THICKETS.map(({ kind, at, reach, count, spacing, size: [small, large], follow }) => {
    const center = new THREE.Vector3(...at)
    const edge = (perch: Perch) => perch.point.distanceTo(center) / reach
    const spots = perches(count, spacing, (perch) => edge(perch) < 1 && isSeen(perch) && !coversMouth(perch, large * 0.3) && perch.normal.y > -0.25, 600)
    // giữa khóm cao, ra mép thấp dần
    return spots.map((perch) => perchMatrix(perch, (small + random() * (large - small)) * (1.1 - 0.45 * edge(perch) ** 2), random() * 6.28, follow, SINK[kind]))
  })
  const crusts = CRUSTS.map(({ kind, count, spacing, size: [small, large], facing }, i) => {
    const spots = perches(count, spacing, (perch) => isSeen(perch) && perch.point.z < 5 && faces(perch, facing) && inPatch(perch, seed + 20 + i, isCarpet(kind) ? -0.3 : 0.08))
    const matrices = spots.flatMap((perch) => {
      const size = small + random() ** 2 * (large - small)
      const yaw = random() * 6.28
      if (!isCarpet(kind) && !kind.startsWith('hai_mien')) return [perchMatrix(perch, size, yaw, 0.9, 0.004)]
      const laid = layFlat(perch, size * CARPET_REACH[isMatKind(kind) ? 'mat' : 'leaf'], dust)
      return laid ? [perchMatrix(laid, size, yaw, 1, 0.004)] : []
    })
    return { kind, matrices }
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

/** Đống vụn rộng cả mét: nghiêng theo mặt cát, không thì một bên hở đáy */
function settleHeap(site: Site, place: THREE.Matrix4, local: THREE.Matrix4) {
  const matrix = settle(site, place, local)
  const at = new THREE.Vector3().setFromMatrixPosition(matrix)
  const slope = (dx: number, dz: number) => site.height(at.x - dx, at.z - dz) - site.height(at.x + dx, at.z + dz)
  const normal = new THREE.Vector3(slope(0.35, 0), 0.7, slope(0, 0.35)).normalize()
  const tilt = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal))
  return tilt.multiply(matrix.setPosition(0, 0, 0)).setPosition(at)
}

export interface Dressing {
  cells: Cell[]
  /** rêu và mảnh vụn của từng khối, chỉ hiện khi lại gần */
  small: { meshes: THREE.Object3D[]; center: THREE.Vector3; cull: () => void }[]
  rockMaterials: THREE.Material[]
  obstacles: Obstacle[]
}

/** Dựng khối rạn có hang tôm ở mỗi chỗ trong places */
export async function createDressing(site: Site, quality: Quality, places: THREE.Matrix4[]): Promise<Dressing> {
  const detail = DETAIL[quality]
  const light = quality !== 'high'
  const [hang, stones, crusts, debris, mats, far, lighter, ...corals] = await Promise.all([
    loadSet('hero/hang.glb'),
    loadSet('hero/tang-ran.glb'),
    loadSet('hero/vat-bam.glb'),
    // điện thoại đã có cuội rời; bản nhẹ của đống vụn chỉ còn là mảnh đen trên cát
    light ? undefined : loadSet('hero/vun.glb'),
    loadSet('hero/mang-reu.glb'),
    loadModel('env/reef_far.glb'),
    loadSet('hero/reef-lod.glb'),
    ...KINDS.map(loadCoral),
  ])
  const roots = { hang, tang_a: stones }
  const pebbleSet = createPebbles(stones, lighter)
  if (light) addLighterLevel(stones, 'tang_a', lighter, 3)
  CRUSTS.forEach(({ kind }) => addLighterLevel(isMatKind(kind) ? mats : crusts, kind, lighter, 2))
  KINDS.forEach((kind, i) => {
    if (hasOwnFar(kind)) return
    addLighterLevel(corals[i], kind, far.scene, 2)
    addLighterLevel(corals[i], kind, lighter, 3)
  })
  // đo mặt đá trước khi bỏ bản nặng, để san hô mọc đúng một chỗ trên mọi máy
  const surfaces = new Map(STONES.map(({ kind }) => [kind, bakedGeometry(roots[kind], kind)]))
  if (light) {
    KINDS.forEach((kind, i) => dropHeaviest(corals[i], kind))
    CRUSTS.forEach(({ kind }) => dropHeaviest(isMatKind(kind) ? mats : crusts, kind))
    dropHeaviest(hang, 'hang_tao')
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
    cells.push(...buildCells(roots[kind], kind, matrices, keepRock, undefined, { near: light ? 1.8 : 2.5, middle: light ? 4 : 9, reach: 90, shadowReach: light ? 5 : undefined, evenShadow: !light, skipFar: !light && kind === 'hang' }))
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
        if (shapeOf(thicket.kind, light) !== kind) return []
        return layoutOf(p).thickets[k].map((local) => ({ matrix: place.clone().multiply(local), color: tintOf(thicket.tints, random) }))
      }),
    )
    if (colonies.length === 0) return
    const plant = BENDS[kind]
    const prepare = plant ? bending(flows.zone_reef, plant, `hero-${kind}`, '_sway') : solid
    const coral = buildCells(root, kind, colonies.map(({ matrix }) => matrix), prepare, colonies.map(({ color }) => color), { ...detail, middle: FLAT.includes(kind) ? 9 : detail.middle, ...(kind === 'brain_coral' ? BRAIN_DETAIL : {}), ...(kind === 'table_coral' ? TABLE_DETAIL[light ? 'light' : 'full'] : {}), lightShadow: true, shadow: quality === 'high' || !plant })
    materialsOf(coral).forEach((material) => growPolyps(material, max.y, TIPS[kind] ?? 0, quality !== 'low' || kind === 'soft_mound', FLAT.includes(kind) ? 1.1 : 0, CLINGING.includes(kind) ? 0.25 : undefined))
    cells.push(...coral)
  })
  const crustSpots = new Map<string, THREE.Matrix4[]>()
  CRUSTS.forEach(({ kind }, i) => {
    const shape = LOOKALIKES[light ? 'light' : 'full'][kind] ?? kind
    const matrices = places.flatMap((place, k) => layoutOf(k).crusts[i].matrices.map((local) => place.clone().multiply(local)))
    crustSpots.set(shape, [...(crustSpots.get(shape) ?? []), ...matrices])
  })
  // các mảng rêu dùng chung chất liệu, mỗi chất liệu chỉ thêm gờ một lần
  const matSkins = new Set<THREE.Material>()
  crustSpots.forEach((matrices, kind) => {
    const isMat = isMatKind(kind)
    const crust = buildCells(isMat ? mats : crusts, kind, matrices, solid, isMat ? matrices.map(() => MAT_TINTS[Math.floor(random() * MAT_TINTS.length)]) : undefined, { ...(isMat ? MAT_DETAIL : LEAF_DETAIL)[light ? 'light' : 'full'], reach: 130, shadow: false })
    if (isMat) materialsOf(crust).forEach((material) => matSkins.add(material))
    cells.push(...crust)
  })

  matSkins.forEach(growRelief)

  const heaps = HEAPS.map(([x, z, size, yaw]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, -0.005, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(size, size, size)),
  )
  if (debris) cells.push(...buildCells(debris, 'vun', places.flatMap((place) => heaps.map((local) => settleHeap(site, place, local))), solid, undefined, { near: 5, middle: light ? 16 : 30, reach: 45, shadow: false, skipFar: !light }))
  const pebbles = places.flatMap((place, k) => layoutOf(k).rubble.stones.map((local) => settle(site, place, local)))
  cells.push(...buildCells(pebbleSet, 'cuoi', pebbles, keepRock, undefined, { near: 12, middle: 40, reach: 120, shadow: false }))

  const tufts = layouts.map((layout) => createTurf(layout.turf, random))
  const twigMaterial = underwater(new THREE.MeshStandardMaterial({ color: '#b9ad92', roughness: 0.9 }))
  const small = places.map((place, k) => {
    const turf = tufts[k % tufts.length].clone()
    turf.applyMatrix4(place)
    const twigs = createTwigs(layoutOf(k).rubble.branches.map((local) => settle(site, place, local)), twigMaterial, random)
    return { meshes: [turf, twigs], center: new THREE.Vector3().setFromMatrixPosition(place), cull: cullInstances(turf, TURF_PATCH) }
  })
  return { cells, small, rockMaterials: [...rockMaterials], obstacles }
}
