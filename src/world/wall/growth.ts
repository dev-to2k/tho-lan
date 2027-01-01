import * as THREE from 'three'
import { loadOptional } from '../../engine/assets'
import type { Quality } from '../../game/types'
import { noise2, seeded } from '../noise'
import { loadCoral } from '../reefModels'
import { type Detail, buildCells, solid, swaying } from '../scatter'
import type { Site } from '../terrain'
import { type Probe, type Surface, STEP, createClearing, createProbe } from './foothold'
import type { WallPart } from './part'
import { WALL_BOUNDS, landmark } from './site'

type Random = () => number

const DENSITY: Record<Quality, number> = { low: 0.38, medium: 0.68, high: 1 }
// Máy yếu không nạp bản đẹp, nên near ở đó là khoảng giữ bản lod1
const DETAIL: Record<Quality, Detail> = {
  low: { near: 3, middle: 3, reach: 15, shadow: false },
  medium: { near: 1.7, middle: 6, reach: 24, shadow: false },
  high: { near: 6, middle: 18, reach: 60 },
}

const LIP = landmark('lm_lip')
const STACK = landmark('lm_boulder')
const HALF_WIDTH = WALL_BOUNDS.halfWidth - 1
const UP = new THREE.Vector3(0, 1, 0)
const SIDEWAYS = new THREE.Vector3(1, 0, 0)
const between = (random: Random, from: number, to: number) => from + random() * (to - from)

// ---------- Loài ----------

interface Kind {
  scale: number
  sway: number
  /** 0 mọc thẳng theo mặt đá, 1 mọc thẳng đứng */
  lift: number
  /** góc xoay quanh thân; quạt chỉ lệch ít để xoè mặt ra khơi */
  turn: number
  sink: number
  /** texture gốc tối, nhân sáng lên để nổi trên đá */
  gain: number
  /** ánh huỳnh quang: dưới sâu không còn nắng đỏ, thiếu nó thì san hô chìm vào màu đá */
  glow: string
  colors: string[]
  /** loài nhỏ mà nhẹ thì cho hiện xa hơn, tính bằng số lần tầm thường */
  reach?: number
}

const HARD = { sway: 0, lift: 0.5, turn: Math.PI, sink: 0.04, gain: 2.6, glow: '#0b0805' }
const SOFT = { sway: 0.06, lift: 0.4, turn: Math.PI, sink: 0.03, gain: 3.6, glow: '#241018' }
const HARD_COLORS = ['#e0b070', '#ccb8dc', '#d8cf80', '#e0988a', '#9fbf98']
const KINDS = {
  staghorn: { ...HARD, scale: 1.1, colors: HARD_COLORS },
  brain_coral: { ...HARD, scale: 0.6, reach: 1.5, colors: ['#e0b070', '#ccb8dc', '#9fbf98'] },
  table_coral: { ...HARD, scale: 0.9, lift: 0.8, colors: HARD_COLORS },
  plate_coral: { ...HARD, scale: 1.5, lift: 0.7, sink: 0.08, colors: ['#e0a468', '#a9ba78', '#c48fb8'] },
  sea_fan: { ...SOFT, scale: 1.6, lift: 0.55, turn: 0.5, gain: 5.5, glow: '#3a1420', colors: ['#f0503a', '#dc9ae0', '#ffb040', '#f08098'] },
  tube_sponge: { ...SOFT, scale: 1.4, sway: 0.02, lift: 0.5, glow: '#2a1c0a', reach: 1.7, colors: ['#d8a8e4', '#f0b838', '#e0704c'] },
  soft_coral: { ...SOFT, scale: 2.2, reach: 1.3, colors: ['#f0a0b4', '#e8c880', '#e0b8e4', '#f07858'] },
} satisfies Record<string, Kind>
type KindName = keyof typeof KINDS

const SHELF_MIX: KindName[] = ['staghorn', 'staghorn', 'table_coral', 'brain_coral', 'plate_coral', 'soft_coral']
const UPPER_MIX: KindName[] = ['plate_coral', 'soft_coral', 'sea_fan', 'tube_sponge']
const LOWER_MIX: KindName[] = ['sea_fan', 'sea_fan', 'soft_coral', 'tube_sponge']

const pick = <T,>(list: T[], random: Random) => list[Math.floor(random() * list.length)]

// ---------- Trồng ----------

interface Growth {
  kind: KindName
  matrix: THREE.Matrix4
  color: THREE.Color
}

/** Gốc chìm vào đá, thân chìa theo mặt đá rồi vươn lên */
function standOn({ point, normal }: Surface, kind: Kind, size: number, turn: number) {
  const axis = normal.clone().lerp(UP, kind.lift).normalize()
  const side = UP.clone().cross(axis)
  if (side.lengthSq() < 0.05) side.copy(SIDEWAYS)
  const front = side.normalize().clone().cross(axis).normalize()
  side.crossVectors(axis, front)
  const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, axis, front))
  rotation.multiply(new THREE.Quaternion().setFromAxisAngle(UP, turn))
  const root = point.clone().addScaledVector(axis, -kind.sink * size)
  return new THREE.Matrix4().compose(root, rotation, new THREE.Vector3(size, size, size))
}

interface Patch {
  /** tâm cụm: hai toạ độ đưa cho surfaceAt */
  u: number
  v: number
  count: number
  spacing: number
  mix: KindName[]
}

interface Garden {
  random: Random
  isClear: ReturnType<typeof createClearing>
  probe: Probe
}

const MIN_NORMAL_Y = -0.3 // mặt úp xuống hơn mức này thì bỏ, khỏi mọc ngược

/** Một cụm: một loài một màu làm chủ, lẫn vài con khác, nhỏ dần ra mép */
function growPatch({ random, isClear, probe }: Garden, surfaceAt: (u: number, v: number) => Surface, { u, v, count, spacing, mix }: Patch): Growth[] {
  const main = pick(mix, random)
  const mainColor = pick(KINDS[main].colors, random)
  return Array.from({ length: count }, (_, i): Growth | null => {
    const angle = random() * 6.28
    const away = Math.sqrt(i) * spacing
    const name = random() < 0.7 ? main : pick(mix, random)
    const kind: Kind = KINDS[name]
    const size = kind.scale * (1.2 - (0.5 * i) / count) * between(random, 0.6, 1.15)
    const turn = between(random, -kind.turn, kind.turn)
    const hex = name === main && random() < 0.8 ? mainColor : pick(kind.colors, random)
    const color = new THREE.Color(hex).multiplyScalar(kind.gain * between(random, 0.75, 1.15))
    const surface = surfaceAt(u + Math.cos(angle) * away, v + Math.sin(angle) * away)
    if (surface.normal.y < MIN_NORMAL_Y || !isClear(surface.point, size * 0.35)) return null
    const matrix = standOn(surface, kind, size, turn)
    const axis = new THREE.Vector3().setFromMatrixColumn(matrix, 1).normalize()
    const isOpen = probe.isOpen(surface.point.clone().addScaledVector(axis, 0.12), axis, size * 0.5)
    return isOpen ? { kind: name, matrix, color } : null
  }).filter((growth) => growth !== null)
}

const SHELF_PATCHES = 88
const SHELF_DEPTH = 7
const FACE_PATCHES = 190
const FACE_TOP = -10.3
const FACE_BOTTOM = -17.4
const SAND_PATCHES = 7

function lipAt(site: Site, x: number) {
  let z = LIP.z - 6
  while (z < LIP.z + 4 && site.height(x, z) > -10.9) z += STEP
  return z
}

/** Thềm trên: dày ở mép có nắng, lùi vào bờ thì thưa dần */
function growShelf(site: Site, garden: Garden) {
  const { random, probe } = garden
  const patches = Array.from({ length: SHELF_PATCHES }, (_, i) => {
    const u = -HALF_WIDTH + ((i + random()) * HALF_WIDTH * 2) / SHELF_PATCHES
    const back = random() ** 2.5
    const count = Math.round((noise2(u * 0.16, 40) * 0.5 + 0.75) * (11 - back * 7))
    return { u, v: lipAt(site, u) - back * SHELF_DEPTH, count, spacing: 0.36, mix: SHELF_MIX }
  })
  const sand = Array.from({ length: SAND_PATCHES }, () => {
    const angle = random() * 6.28
    return { u: Math.cos(angle) * between(random, 5, 16), v: Math.sin(angle) * 5, count: 3, spacing: 0.4, mix: SHELF_MIX }
  })
  return [...patches, ...sand].flatMap((patch) => growPatch(garden, probe.top, patch))
}

/** Mặt vách: thành đám theo nhiễu, để chỗ dày chỗ trống */
function growFace(garden: Garden) {
  const { random, probe } = garden
  return Array.from({ length: FACE_PATCHES }, () => ({ u: between(random, -HALF_WIDTH, HALF_WIDTH), v: between(random, FACE_BOTTOM, FACE_TOP) })).flatMap(({ u, v }) => {
    const richness = noise2(u * 0.17 + 9, v * 0.3)
    if (richness < -0.2) return []
    const mix = v > -12.5 ? UPPER_MIX : LOWER_MIX
    return growPatch(garden, probe.front, { u, v, count: 5 + Math.round(richness * 8), spacing: 0.42, mix })
  })
}

const DEEP_PATCHES: [x: number, z: number, count: number][] = [[-1.1, -1.2, 4], [-1.9, -1, 3], [0, -1.4, 3]]

function growDeep(garden: Garden) {
  return DEEP_PATCHES.flatMap(([x, z, count]) =>
    growPatch(garden, garden.probe.top, { u: STACK.x + x, v: STACK.z + z, count, spacing: 0.3, mix: ['tube_sponge', 'sea_fan'] }),
  )
}

// ---------- Mốc quạt đỏ ----------

const FAN = landmark('lm_fan')
// mốc nằm ngay trên một hang tôm, nên quạt bám lên vách giữa hai hang
const FAN_ROOT = { x: FAN.x + 1.6, y: -14.7 }
const FAN_SIZE = 2.6 // model cao 0,77 m
const FAN_COLOR = new THREE.Color('#ff2a18').multiplyScalar(6)
const FAN_GLOW = new THREE.Color('#ff2a10').multiplyScalar(5)
const FAN_LIFT = 0.58
const FAN_CLEAR = 1.35
const FAN_SKIRT: [dx: number, dy: number, count: number][] = [[-1.5, 0.9, 7], [-2.6, 1.6, 7], [1.5, 0.6, 6], [0.2, -0.6, 5], [2.6, 1.8, 6], [-0.6, 2.6, 6]]

function growLandmark(garden: Garden) {
  const fan: Growth = {
    kind: 'sea_fan',
    matrix: standOn(garden.probe.front(FAN_ROOT.x, FAN_ROOT.y), { ...KINDS.sea_fan, lift: FAN_LIFT }, FAN_SIZE, 0),
    color: FAN_COLOR,
  }
  const skirt = FAN_SKIRT.flatMap(([dx, dy, count]) =>
    growPatch(garden, garden.probe.front, { u: FAN_ROOT.x + dx, v: FAN_ROOT.y + dy, count, spacing: 0.36, mix: LOWER_MIX }),
  )
  return { fan, skirt }
}

/** Không mọc chồng lên quạt mốc hay che nó khi nhìn từ ngoài khơi */
function besideFan(fan: Growth) {
  const middle = new THREE.Vector3(0, 0.3, 0).applyMatrix4(fan.matrix)
  const at = new THREE.Vector3()
  return ({ matrix }: Growth) => {
    at.setFromMatrixPosition(matrix)
    return Math.hypot(at.x - middle.x, at.y - middle.y) > FAN_CLEAR
  }
}

// ---------- Ráp ----------

/** Gom các bản của một loài từ đẹp tới nhẹ, đặt tên theo lối buildCells tìm */
function levelsRoot(name: KindName, glow: THREE.ColorRepresentation, scene: THREE.Object3D, far: THREE.Object3D | undefined, quality: Quality) {
  const sources = [quality === 'low' ? undefined : scene.getObjectByName(name), scene.getObjectByName(`${name}_lod1`)]
  if (name !== 'sea_fan') sources.push(far?.getObjectByName(`${name}_lod2`)) // bản xa của quạt không nhẹ hơn lod1
  const meshes = sources.filter((source) => source !== undefined) as THREE.Mesh[]
  const material = (meshes[0].material as THREE.MeshStandardMaterial).clone()
  material.emissive.set(glow)
  material.emissiveMap = material.map
  const root = new THREE.Group()
  meshes.forEach(({ geometry }, level) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = level === 0 ? name : `${name}_lod${level}`
    root.add(mesh)
  })
  return root
}

/** Nhánh quạt ra xa thì mảnh hơn một điểm ảnh: bản ảnh thu nhỏ trộn nhánh với kẽ hở thành một mảng đều, cắt theo ngưỡng thì cả tấm đặc kịt hoặc mất hẳn.
 *  Nên lấy ảnh nét hơn một bậc rồi vẽ trong mờ đúng theo phần nhánh chiếm: gần thì mép sắc, xa thì thưa dần. */
function keepTwigs(material: THREE.Material) {
  const { onBeforeCompile } = material
  material.transparent = true
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      /* glsl */ `vec2 twigTexel = vMapUv * vec2(textureSize(map, 0));
      float twigMip = 0.5 * log2(max(dot(dFdx(twigTexel), dFdx(twigTexel)), dot(dFdy(twigTexel), dFdy(twigTexel))));
      float twigEdge = mix(4.0, 1.3, smoothstep(0.0, 3.0, twigMip));
      diffuseColor.a = clamp((texture2D(map, vMapUv, -1.0).a - 0.33) * twigEdge + 0.5, 0.0, 1.0);
      if (diffuseColor.a < 0.1) discard;`,
    )
  }
}

function lookOf(name: KindName) {
  const { sway } = KINDS[name]
  if (sway === 0) return solid
  return (source: THREE.MeshStandardMaterial) => {
    const material = swaying(sway, '_sway', `wall-${name}`)(source)
    if (material.alphaTest > 0) keepTwigs(material)
    return material
  }
}

async function buildKind(name: KindName, growths: Growth[], far: THREE.Object3D | undefined, quality: Quality, glow: THREE.ColorRepresentation = KINDS[name].glow) {
  const scene = name === 'tube_sponge' ? await loadCoral(name) : (await loadOptional(`env/coral/${name}.glb`))?.scene
  if (!scene) return []
  const look = lookOf(name)
  const root = levelsRoot(name, glow, scene, far, quality)
  const detail = DETAIL[quality]
  const { reach = 1 }: Kind = KINDS[name]
  const cells = buildCells(root, name, growths.map(({ matrix }) => matrix), look, undefined, { ...detail, reach: detail.reach * reach })
  cells.forEach(({ items }) => items.forEach((item, i) => (item.color = growths[i].color)))
  return cells
}

/** cliff là lớp đá đã đặt xong, để san hô bám lên mặt đá */
export async function createGrowth(site: Site, quality: Quality, cliff: WallPart): Promise<WallPart> {
  const random = seeded(131)
  const garden: Garden = { random, isClear: createClearing(site), probe: createProbe(site, cliff) }
  const { fan, skirt } = growLandmark(garden)
  const wild = [...growShelf(site, garden), ...growFace(garden), ...growDeep(garden)].filter(() => random() < DENSITY[quality])
  const planted = [...skirt, ...wild].filter(besideFan(fan))
  const far = (await loadOptional('env/reef_far.glb'))?.scene
  const names = Object.keys(KINDS) as KindName[]
  const cells = await Promise.all([
    buildKind('sea_fan', [fan], far, quality, FAN_GLOW), // quạt mốc rực hơn nên có vật liệu riêng
    ...names.map((name) => buildKind(name, planted.filter(({ kind }) => kind === name), far, quality)),
  ])
  return { cells: cells.flat(), objects: [], obstacles: [] }
}
