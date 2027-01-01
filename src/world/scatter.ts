import * as THREE from 'three'
import { loadOptional, loadTexture } from '../engine/assets'
import { underwater, waterUniforms } from '../engine/water'
import type { Obstacle } from '../engine/player'
import type { SolidSource } from '../engine/solids'
import type { Quality } from '../game/types'
import { FADE_SEC, FadeLayer } from './crossfade'
import { noise2, seeded } from './noise'
import { flows, PLANTS, type Flow, type Plant } from './flow'
import { createPebbles, dropHeaviest, hasOwnFar, loadCoral, loadSet } from './reefModels'
import type { Site } from './terrain'

type Random = () => number

export interface DenSpot {
  x: number
  z: number
  yaw: number
}

// Bảng nhuộm của phòng đồ họa (01-thong-so-ky-thuat.md): texture san hô trung tính, mỗi bụi một màu
const HARD_CORAL = ['#c9a06a', '#a98a5c', '#9c8fb0', '#b7ad72', '#c98f7c', '#8fa08a']

const UP = new THREE.Vector3(0, 1, 0)
const normal = new THREE.Vector3()
const spin = new THREE.Quaternion()
const tilt = new THREE.Quaternion()

/** Đặt một vật lên đáy, nghiêng theo mặt đất một phần */
export function groundMatrix(site: Site, x: number, z: number, scale: number, yaw: number, sink: number, lean: number) {
  site.normal(x, z, normal)
  normal.lerp(UP, 1 - lean).normalize()
  tilt.setFromUnitVectors(UP, normal)
  spin.setFromAxisAngle(UP, yaw)
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, site.height(x, z) - sink, z),
    tilt.clone().multiply(spin),
    new THREE.Vector3(scale, scale, scale),
  )
}

/** Khoảng cách đổi bản chi tiết, tính bằng số lần bán kính vật: vật to thì giữ bản đẹp lâu hơn */
export interface Detail {
  near: number
  middle: number
  reach: number
  shadow?: boolean
  /** bóng vẽ bằng bản xa nhất: vật có cả trăm cây thì bóng nhòe lẫn vào nhau, không cần dáng kỹ */
  lightShadow?: boolean
  /** quá mấy mét thì vật thôi đổ bóng, mặc định SHADOW_REACH */
  shadowReach?: number
  /** bóng dùng một bản cho mọi khoảng cách: thêm ít tam giác, bớt một lượt vẽ mỗi loài */
  evenShadow?: boolean
  /** loài ít cây: bản vừa dùng tới hết tầm nhìn, đỡ một lượt vẽ riêng cho bản xa */
  skipFar?: boolean
}

const DETAIL: Record<Quality, Detail> = {
  low: { near: 2.5, middle: 6, reach: 34, shadowReach: 6 },
  medium: { near: 3, middle: 7.5, reach: 40, shadowReach: 8 },
  high: { near: 6, middle: 18, reach: 60, evenShadow: true },
}
// Chặn theo mét, tính từ mép vật. Nước giữ lại exp(-0,18 * d) độ tương phản: 6 m còn 34%, 11 m còn 14%, 24 m còn 1%
const NEAR_LIMIT = 6
const MIDDLE_LIMIT = 11
const REACH_LIMIT = 24
const SHADOW_REACH = 10
/** San hô mới có bản xa 300-500 tam giác vẫn đủ dáng, nên điện thoại đổi sang bản đó sớm hơn đá */
const CORAL_DETAIL: Record<Quality, { near: number; middle: number }> = {
  low: { near: 1.5, middle: 9 },
  medium: { near: 2.5, middle: 7 },
  high: { near: 6, middle: 18 },
}
/** Trên điện thoại, đá tảng ngoài rạn sang bản xa cùng lúc với đá ở khối rạn mẫu (hero/dressing.ts) */
const STONE_MIDDLE = 4
const SHADOW_RADII = 30 // lon, chai nhỏ cỡ bàn tay thì xa vài mét là bóng nhỏ hơn một điểm của bản đồ bóng
const SHADOW_COARSE = 6 // chừng này mét cuối của tầm bóng lấy từ bản xa nhất
export const VIEW_MARGIN = 1.2 // bóng đổ của vật nằm ngoài mép khung hình
export const SWAY_MARGIN = 0.4 // chỗ cho cây ngả theo dòng nước

export let detailScale = 1
/** Máy vẽ chậm thì game hạ số này, mọi vật đổi sang bản nhẹ sớm hơn */
export function setDetailScale(scale: number) {
  detailScale = scale
}

export interface Item {
  matrix: THREE.Matrix4
  color?: THREE.Color
  center: THREE.Vector3
  radius: number
  /** tới camera, tính lại mỗi khung hình */
  distance: number
  limits: Limits
  shadowLimits: Limits
  /** mức đang vẽ, mức vừa bỏ và lúc đổi, để hai bản tan vào nhau */
  level?: number
  before?: number
  changedAt?: number
}

/** Một loại vật: mỗi khung hình chia từng cây vào bản gần, bản xa hoặc ẩn đi */
export interface Cell {
  near: THREE.Group
  far: THREE.Group | null
  levels: THREE.InstancedMesh[][]
  /** Chỉ vẽ vào bản đồ bóng, dùng lưới bản nhẹ: bóng nhòe nên không ai thấy khác */
  shadows: THREE.InstancedMesh[][]
  items: Item[]
  detail: Detail
  /** chỗ vẽ các cây đang đổi mức, xếp như levels. Vật nhỏ thì không có */
  fades?: FadeLayer[][]
  /** camera đứng đâu ở khung hình trước */
  seenFrom?: THREE.Vector3
  /** Lưới nhẹ để người lặn chạm vào, chỉ có ở vật cứng. Mọi máy dùng cùng một lưới, trừ vách lớn */
  solids: SolidSource[]
}

/** Đá và san hô cứng. Cuội, rong, quạt biển, san hô mềm thì bơi lướt qua được */
const HARD = /^(tang_a|cliff|boulder|rock_\d|wall_\d+|den_\d+|hang|brain_coral|table_coral|plate_coral|staghorn|tube_sponge|pipe|pipe_broken|anchor|trap|wreck_boat)$/
/** Vách lớn thì bản nhẹ lệch bản đang thấy cả gang tay, nên chạm theo bản đầy đủ */
const HUGE = /^(cliff|wall_\d+)$/
/** Vật nhỏ hơn ngần này thì gạt qua được, mét */
const SOLID_RADIUS = 0.25

function solidsOf(root: THREE.Object3D, name: string, levels: THREE.InstancedMesh[][], items: Item[]): SolidSource[] {
  if (!HARD.test(name)) return []
  // máy yếu đã bỏ bản nặng nhất thì bản đầu tiên của nó chính là _lod1 của máy mạnh
  const isLightened = root.getObjectByName(`${name}_unused`) !== undefined
  const light = isLightened || HUGE.test(name) ? levels[0] : levels[1] ?? levels[0]
  const matrices = items.filter(({ radius }) => radius > SOLID_RADIUS).map(({ matrix }) => matrix)
  return light.map(({ geometry }) => ({ geometry, matrices }))
}

/** Khoảng cách đổi mức của một vật, mét, tính tới tâm vật */
interface Limits {
  near: number
  middle: number
  reach: number
}

type Prepare = (m: THREE.MeshStandardMaterial) => THREE.Material

const viewFrustum = new THREE.Frustum()
export const viewMatrix = new THREE.Matrix4()
const viewSphere = new THREE.Sphere()

/** Gọi mỗi khung hình trước khi cập nhật cảnh, sau khi camera đã đứng yên chỗ */
export function rememberView(camera: THREE.Camera) {
  viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
}

export const inView = (bounds: THREE.Sphere) => viewFrustum.intersectsSphere(bounds)
export const boxInView = (bounds: THREE.Box3) => viewFrustum.intersectsBox(bounds)

/** Mọi mesh con của một node thành InstancedMesh, chỗ trống đủ cho tất cả */
function instanced(node: THREE.Object3D, capacity: number, prepare: Prepare, drawOrder: number) {
  const meshes: THREE.InstancedMesh[] = []
  node.updateWorldMatrix(true, true)
  node.traverse((child) => {
    const source = child as THREE.Mesh
    if (!source.isMesh) return
    const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld)
    const mesh = new THREE.InstancedMesh(geometry, prepare(source.material as THREE.MeshStandardMaterial), capacity)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.name = node.name
    mesh.count = 0
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    // vẽ gần trước xa sau: phần bị che khỏi phải tô màu
    mesh.renderOrder = drawOrder
    meshes.push(mesh)
  })
  return meshes
}

/** Bản sao chỉ hiện trong lượt vẽ bóng: lượt vẽ chính bắt đầu thì số cây về 0 */
export function shadowOnly(source: THREE.InstancedMesh) {
  const mesh = new THREE.InstancedMesh(source.geometry, source.material, source.instanceMatrix.count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.castShadow = true
  mesh.frustumCulled = false
  mesh.onBeforeRender = () => {
    mesh.count = 0
  }
  return mesh
}

function createItem(matrix: THREE.Matrix4, box: THREE.Box3, detail: Detail, color?: THREE.Color): Item {
  const center = box.getCenter(new THREE.Vector3()).applyMatrix4(matrix)
  const size = box.getSize(new THREE.Vector3()).multiply(new THREE.Vector3().setFromMatrixScale(matrix))
  const radius = size.length() / 2
  const limits = limitsOf(radius, detail)
  return { matrix, color, center, radius, distance: 0, limits, shadowLimits: shadowLimitsOf(radius, detail, limits) }
}

const CLIFF_DETAIL: Record<Quality, Detail> = {
  low: { ...DETAIL.low, near: 1.3, middle: 2.6, lightShadow: true },
  medium: { ...DETAIL.medium, near: 1.3, middle: 2.6, lightShadow: true },
  high: { ...DETAIL.high, near: 1.6, skipFar: true },
}

const groupOf = (levels: THREE.InstancedMesh[][]) => {
  const group = new THREE.Group()
  levels.forEach((meshes) => meshes.forEach((mesh) => group.add(mesh)))
  return group
}

/** Bản xa lấy theo tên `<name>_lod1`, `<name>_lod2` nếu có trong root. colors: màu nhuộm riêng của từng cây, cùng thứ tự với matrices */
export function buildCells(
  root: THREE.Object3D,
  name: string,
  matrices: THREE.Matrix4[],
  prepare: Prepare,
  colors?: THREE.Color[],
  detail: Detail = DETAIL.medium,
): Cell[] {
  const node = root.getObjectByName(name)
  if (!node || matrices.length === 0) return []
  const nodes = [node, root.getObjectByName(`${name}_lod1`), root.getObjectByName(`${name}_lod2`)].filter((n) => n !== undefined)
  if (detail.skipFar) nodes.splice(2)
  const levels = nodes.map((n, i) => instanced(n, matrices.length, prepare, i))
  // máy mạnh không vẽ tới bản _lod3 nhưng bóng thì dùng được
  const lightest = root.getObjectByName(`${name}_lod3`)
  const lightCasters = lightest ? [instanced(lightest, matrices.length, prepare, 0)] : levels.slice(-1)
  const casters = detail.lightShadow ? lightCasters : levels.slice(Math.min(1, levels.length - 1))
  const shadows = detail.shadow === false ? [] : casters.map((meshes) => meshes.map(shadowOnly))
  const box = new THREE.Box3()
  levels[0].forEach((mesh) => {
    mesh.geometry.computeBoundingBox()
    box.union(mesh.geometry.boundingBox!)
  })
  const items = matrices.map((matrix, i) => createItem(matrix, box, detail, colors?.[i]))
  const far = levels.slice(1)
  return [{ near: groupOf([levels[0], ...shadows]), far: far.length > 0 ? groupOf(far) : null, levels, shadows, items, detail, solids: solidsOf(root, name, levels, items) }]
}

/** Dồn cây của other sang cell cùng loài, cùng lưới để vẽ chung một lượt. Gọi lúc nào cũng được */
export function adopt(cell: Cell, other: Cell) {
  cell.items.push(...other.items.splice(0))
  for (const mesh of [...cell.levels, ...cell.shadows].flat()) {
    mesh.dispose() // bộ đệm cũ hết chỗ, có khi đã nằm trên card
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cell.items.length * 16), 16).setUsage(THREE.DynamicDrawUsage)
    mesh.instanceColor = null
  }
}

/** Lấy sắc độ của màu, pha chút trắng cho bớt gắt rồi nâng sáng vì texture gốc tối */
function paletteOf(colors: string[], white = 0.12, gain = 1.9) {
  return colors.map((hex) => {
    const color = new THREE.Color(hex)
    return color.multiplyScalar(1 / Math.max(color.r, color.g, color.b)).lerp(new THREE.Color(1, 1, 1), white).multiplyScalar(gain)
  })
}

function pickTint(random: Random, palette: THREE.Color[]) {
  return palette[Math.floor(random() * palette.length)].clone().multiplyScalar(0.8 + random() * 0.5)
}

function limitsOf(radius: number, { near, middle, reach }: Detail): Limits {
  return {
    near: Math.min(near * radius, NEAR_LIMIT + radius),
    middle: Math.min(middle * radius, MIDDLE_LIMIT + radius),
    reach: Math.min(reach * radius, REACH_LIMIT + radius),
  }
}

/** Bóng có lưới riêng: gần thì bản vừa, xa thì bản xa nhất, quá shadowReach thì thôi */
function shadowLimitsOf(radius: number, { shadowReach = SHADOW_REACH, evenShadow }: Detail, limits: Limits): Limits {
  const reach = Math.min(shadowReach + radius, SHADOW_RADII * radius, limits.reach)
  return { near: evenShadow ? reach : reach - SHADOW_COARSE, middle: reach, reach }
}

function levelAt(distance: number, { near, middle, reach }: Limits) {
  if (distance > reach) return -1
  if (distance < near) return 0
  return distance < middle ? 1 : 2
}

function addInstance(meshes: THREE.InstancedMesh[], matrix: THREE.Matrix4, color?: THREE.Color) {
  for (const mesh of meshes) {
    mesh.setMatrixAt(mesh.count, matrix)
    if (color) mesh.setColorAt(mesh.count, color)
    mesh.count++
  }
}

/** Chỉ gửi phần đang dùng của bộ đệm lên GPU */
function upload(mesh: THREE.InstancedMesh) {
  mesh.visible = mesh.count > 0
  if (!mesh.visible) return
  for (const buffer of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!buffer) continue
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0, mesh.count * buffer.itemSize)
    buffer.needsUpdate = true
  }
}

/** Bán kính nhỏ hơn chừng này (mét) thì đổi mức ít ai thấy, khỏi tốn thêm shader và lượt vẽ */
const FADE_RADIUS = 0.5
/** Vật nhỏ đổi sang bản đẹp nhất lúc đã ở sát mắt nên vẫn choán khung hình; nhỏ hơn mức này mới bỏ qua */
const CLOSE_FADE_RADIUS = 0.2
/** ra xa hơn ngưỡng chừng này mới đổi sang bản nhẹ, để đứng ngay ngưỡng không đổi qua đổi lại */
const SWITCH_SLACK = 1.06

export const needsFade = ({ levels, items }: Cell) => levels.length > 1 && items.some(({ radius }) => radius > FADE_RADIUS)

/** Camera nhảy xa hơn chừng này trong một khung hình là sang chỗ khác, không có gì để tan vào nhau */
const JUMP = 1.5

/** Chọn mức cho cây, và nhớ lúc nó đổi mức */
function chooseLevel(item: Item, now: number, isJump: boolean) {
  const distance = item.distance / detailScale
  const wanted = levelAt(distance, item.limits)
  if (isJump || item.level === undefined) {
    item.changedAt = undefined
    item.level = wanted
    return wanted
  }
  const isGettingCoarser = wanted > item.level && item.level >= 0
  if (isGettingCoarser && levelAt(distance / SWITCH_SLACK, item.limits) === item.level) return item.level
  if (wanted === item.level) return wanted
  item.before = item.level
  item.changedAt = now
  item.level = wanted
  return wanted
}

/** Vật to hiện ra hay mất đi ở cuối tầm nhìn: nước còn giữ 1% tương phản, tan dần cũng không ai thấy */
const isLostInWater = ({ level = -1, before = -1, distance }: Item) => Math.min(level, before) < 0 && distance / detailScale > REACH_LIMIT

const isWorthFading = (item: Item) => {
  const { radius, level, before } = item
  if (isLostInWater(item)) return false
  return radius > FADE_RADIUS || (radius > CLOSE_FADE_RADIUS && (level === 0 || before === 0))
}

/** Vẽ cây đang đổi mức bằng hai bản tan vào nhau. false: cây này vẽ bình thường */
function addFading(fades: FadeLayer[][], item: Item, now: number) {
  const progress = (now - (item.changedAt ?? -FADE_SEC)) / FADE_SEC
  const { level = -1, before = -1 } = item
  if (progress < 0 || progress >= 1) return false
  // mức -1 là quá xa nên không vẽ: cây hiện dần ra hoặc tan dần đi một mình
  const [fresh, old] = [level, before].map((at) => (at < 0 ? [] : atLevel(fades, at)))
  if (fresh === old || [...fresh, ...old].some((layer) => layer.isFull)) return false
  fresh.forEach((layer) => layer.add(item.matrix, Math.max(progress, 0.001), item.color))
  old.forEach((layer) => layer.add(item.matrix, -progress, item.color))
  return true
}

/** Thêm ngần này tam giác để bớt một lượt vẽ thì có lời */
const CHEAP_MERGE = 2500
export const trianglesOf = (meshes: THREE.InstancedMesh[]) => meshes.reduce((sum, { geometry }) => sum + (geometry.index ?? geometry.attributes.position).count / 3, 0)

/** Bản xa chỉ còn lác đác vài cây thì vẽ luôn bằng bản nét hơn đang có sẵn, khỏi tốn riêng một lượt vẽ */
function mergeFew(levels: THREE.InstancedMesh[][]) {
  for (let i = levels.length - 1; i > 0; i--) {
    const [coarse] = levels[i]
    const finer = levels[i - 1]
    if (coarse.count === 0 || finer[0].count === 0) continue
    if (coarse.count * (trianglesOf(finer) - trianglesOf(levels[i])) > CHEAP_MERGE) continue
    for (const mesh of finer) {
      mesh.instanceMatrix.array.set(coarse.instanceMatrix.array.subarray(0, coarse.count * 16), mesh.count * 16)
      if (mesh.instanceColor && coarse.instanceColor) mesh.instanceColor.array.set(coarse.instanceColor.array.subarray(0, coarse.count * 3), mesh.count * 3)
      mesh.count += coarse.count
    }
    levels[i].forEach((mesh) => (mesh.count = 0))
  }
}

const atLevel = <T,>(levels: T[], level: number) => levels[Math.min(level, levels.length - 1)]

export function showCells(cells: Cell[], camera: THREE.Vector3) {
  const now = waterUniforms.uTime.value
  for (const cell of cells) {
    const { levels, shadows, items } = cell
    if (!cell.fades) cell.fades = needsFade(cell) ? levels.map((meshes) => meshes.map((mesh) => new FadeLayer(mesh))) : []
    else cell.fades.flat().forEach((layer) => layer.clear())
    const { fades } = cell
    const isJump = !cell.seenFrom || cell.seenFrom.distanceTo(camera) > JUMP
    cell.seenFrom = (cell.seenFrom ?? new THREE.Vector3()).copy(camera)
    const meshes = [...levels, ...shadows].flat()
    meshes.forEach((mesh) => (mesh.count = 0))
    items.forEach((item) => (item.distance = item.center.distanceTo(camera)))
    items.sort((a, b) => a.distance - b.distance)
    for (const item of items) {
      // máy chậm: coi như mọi thứ ở xa hơn, bản nhẹ vào sớm hơn
      const level = chooseLevel(item, now, isJump)
      if (level < 0 && fades.length === 0) continue
      if (inView(viewSphere.set(item.center, item.radius + SWAY_MARGIN))) {
        const isFading = fades.length > 0 && isWorthFading(item) && addFading(fades, item, now)
        if (!isFading && level >= 0) addInstance(atLevel(levels, level), item.matrix, item.color)
      }
      if (level < 0) continue
      if (shadows.length === 0) continue
      const shade = levelAt(item.distance, item.shadowLimits)
      if (shade >= 0 && inView(viewSphere.set(item.center, item.radius + VIEW_MARGIN))) addInstance(atLevel(shadows, shade), item.matrix)
    }
    // vật lớn đổi mức bằng cách tan vào nhau, gộp thì hình nhảy
    if (fades.length === 0) mergeFew(levels)
    meshes.forEach(upload)
    fades.flat().forEach((layer) => layer.flush())
  }
}

const prepared = new WeakMap<THREE.Material, Map<string, THREE.Material>>()
/** Mỗi vật liệu gốc chỉ vá nước một lần cho mỗi kiểu dùng */
function once(material: THREE.MeshStandardMaterial, key: string, make: (copy: THREE.MeshStandardMaterial) => THREE.Material) {
  const variants = prepared.get(material) ?? new Map<string, THREE.Material>()
  prepared.set(material, variants)
  if (!variants.has(key)) variants.set(key, make(material.clone()))
  return variants.get(key)!
}

export const solid = (material: THREE.MeshStandardMaterial) => once(material, 'solid', (copy) => underwater(copy))

/** Lá rong, san hô mềm: đung đưa theo sóng, COLOR.r là trọng số */
export function swaying(amount: number, weight: string, key: string, tint: THREE.ColorRepresentation = '#ffffff') {
  const attribute = weight.match(/\b(aSway|_sway)\b/)?.[0]
  return (material: THREE.MeshStandardMaterial) =>
    once(material, key, (copy) => {
      copy.side = THREE.DoubleSide
      copy.color.multiply(new THREE.Color(tint))
      if (copy.transparent || copy.alphaMap || copy.alphaTest > 0) {
        copy.transparent = false
        copy.alphaTest = 0.4
      }
      return underwater(copy, {
        key: `sway-${key}`,
        translucency: 0.55,
        patch: (shader) => {
          shader.uniforms.uTime = waterUniforms.uTime
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\nuniform float uTime;${attribute ? `\nattribute float ${attribute};` : ''}`)
            .replace(
              '#include <begin_vertex>',
              /* glsl */ `#include <begin_vertex>
              #ifdef USE_INSTANCING
                vec3 root = instanceMatrix[3].xyz;
              #else
                vec3 root = modelMatrix[3].xyz;
              #endif
              float sw = ${weight};
              float ph = dot(root.xz, vec2(0.35, 0.22));
              transformed.x += sw * ${amount.toFixed(3)} * (sin(uTime * 0.9 + ph + position.y * 0.5) + 0.35 * sin(uTime * 2.1 + ph * 3.0 + position.y * 1.7));
              transformed.z += sw * ${(amount * 0.7).toFixed(3)} * cos(uTime * 0.75 + ph * 1.3 + position.y * 0.6);`,
            )
        },
      })
    })
}

/** Rong, cỏ, san hô mềm uốn theo dòng chảy. weight: thuộc tính vẽ sẵn chỗ nào được lay, bỏ trống thì uốn cả cây */
export function bending(flow: Flow, plant: Plant, key: string, weight?: string) {
  return (material: THREE.MeshStandardMaterial) =>
    once(material, key, (copy) => {
      copy.side = THREE.DoubleSide
      if (copy.transparent || copy.alphaMap || copy.alphaTest > 0) {
        copy.transparent = false
        copy.alphaTest = 0.4
      }
      return underwater(copy, {
        key: `bend-${key}`,
        translucency: 0.55,
        patch: (shader) => {
          Object.assign(shader.uniforms, {
            uTime: waterUniforms.uTime,
            uFlowDiver: { value: flow.diver.position },
            uFlowWake: { value: flow.diver.velocity },
            uPlant: { value: [plant.length, plant.bend, plant.yield, plant.lag] },
            uPlantClump: { value: plant.clump ? 1 : 0 },
            uPlantGain: { value: flow.plantGains(plant) },
          })
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\nuniform float uTime;${weight ? `\nattribute float ${weight};` : ''}\n${flow.glsl}`)
            .replace(
              '#include <beginnormal_vertex>',
              /* glsl */ `#include <beginnormal_vertex>
              #ifdef USE_INSTANCING
                mat4 plantM = modelMatrix * instanceMatrix;
              #else
                mat4 plantM = modelMatrix;
              #endif
              // uốn trong không gian thế giới rồi đưa về chỗ cũ; cây chỉ xoay và phóng đều nên chuyển vị là đủ
              float plantS2 = dot(plantM[1].xyz, plantM[1].xyz);
              vec3 plantOld = (plantM * vec4(position, 1.0)).xyz, plantNew = plantOld, plantN = mat3(plantM) * objectNormal;
              plantBend(plantNew, plantN, plantM[3].xyz, uPlant.x * sqrt(plantS2), uTime);
              vec3 plantMove = (transpose(mat3(plantM)) * (plantNew - plantOld)) * ${weight ?? '1.0'} / plantS2;
              objectNormal = mix(objectNormal, transpose(mat3(plantM)) * plantN / plantS2, ${weight ?? '1.0'});`,
            )
            .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += plantMove;')
        },
      })
    })
}

export interface RockGrain {
  color: THREE.Texture
  normal: THREE.Texture
}

interface RockLook {
  sandLine: number
  footing: number
  shade: number
  /** phần ảnh quét giữ lại, còn lại chỉ dùng vân đá; vách phóng to thì ảnh quét bị kéo giãn */
  scan: number
}

/** Đá rạn dựng trong Blender (tools/env/ran): màu, khe, hải miên đã nướng sẵn, chỉ cần thêm vân sát mắt và ánh cát hắt lên */
interface BakedLook {
  sandLine: number
  footing: number
  /** độ gắt của vân nắng, 1 là như mọi vật khác */
  glint?: number
  /** vách to: rêu xanh phủ mặt ngửa, tảo hồng loang ở mặt đứng */
  overgrown?: boolean
}

const BOULDER_SINK = 0.17 // phần chân đá chìm trong cát, theo mét của model
const CLIFF_SINK = 1.3
export const CLIFF_LOOK: RockLook = { sandLine: CLIFF_SINK, footing: 1.4, shade: 0.95, scan: 0.2 }
const CLIFF_BAKED: BakedLook = { sandLine: CLIFF_SINK, footing: 0.5, glint: 0.5, overgrown: true }
export const DEN_LOOK: BakedLook = { sandLine: 0, footing: 0.16 }

export async function loadGrain(): Promise<RockGrain> {
  const [color, normal] = await Promise.all([loadTexture('textures/reefrock_color.webp', true), loadTexture('textures/reefrock_normal.webp', false)])
  return { color, normal }
}

/** Đá quét trên cạn: bớt vàng, thêm tảo vỏ, phủ cát mặt trên và tối dần ở chân. sandLine là độ cao mép cát trong model.
 *  Vân đá chiếu ba trục theo mét thật nên tảng phóng to không bị nhòe. */
export function reefRock(key: string, grain: RockGrain, { sandLine, footing, shade, scan }: RockLook) {
  return (material: THREE.MeshStandardMaterial) =>
    once(material, key, (copy) => {
      copy.normalScale.setScalar(1.6 * scan)
      return underwater(copy, {
        key: `rock-${key}`,
        patch: (shader) => {
          shader.uniforms.uGrainC = { value: grain.color }
          shader.uniforms.uGrainN = { value: grain.normal }
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vRockN; varying float vTone; varying float vFoot;')
            .replace(
              '#include <begin_vertex>',
              /* glsl */ `#include <begin_vertex>
              mat4 rockMatrix = modelMatrix;
              #ifdef USE_INSTANCING
                rockMatrix = modelMatrix * instanceMatrix;
              #endif
              vRockN = mat3(rockMatrix) * normal;
              vTone = fract(sin(dot(rockMatrix[3].xz, vec2(12.99, 78.23))) * 437.5);
              vFoot = smoothstep(${sandLine.toFixed(3)}, ${(sandLine + footing).toFixed(3)}, position.y);`,
            )
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              /* glsl */ `#include <common>
              varying vec3 vRockN; varying float vTone; varying float vFoot;
              uniform sampler2D uGrainC, uGrainN;
              float rHash(vec3 p){ return fract(sin(dot(p, vec3(41.3, 289.1, 97.7))) * 43758.5); }
              float rNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                vec2 e = vec2(0.0, 1.0);
                return mix(
                  mix(mix(rHash(i), rHash(i + e.yxx), f.x), mix(rHash(i + e.xyx), rHash(i + e.yyx), f.x), f.y),
                  mix(mix(rHash(i + e.xxy), rHash(i + e.yxy), f.x), mix(rHash(i + e.xyy), rHash(i + e.yyy), f.x), f.y), f.z); }`,
            )
            .replace(
              '#include <map_fragment>',
              /* glsl */ `#include <map_fragment>
              vec3 rockN = normalize(vRockN);
              vec3 rockW = pow(abs(rockN), vec3(4.0)); rockW /= rockW.x + rockW.y + rockW.z;
              vec3 grainAt = vWPos * 1.2;
              vec3 grain = texture2D(uGrainC, grainAt.zy).rgb * rockW.x + texture2D(uGrainC, grainAt.xz).rgb * rockW.y + texture2D(uGrainC, grainAt.xy).rgb * rockW.z;
              diffuseColor.rgb = mix(vec3(0.24, 0.22, 0.18), diffuseColor.rgb, ${scan.toFixed(2)}) * mix(vec3(1.0), grain * 3.2, 0.7);
              float gray = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
              float patches = rNoise(vWPos * 1.7) * 0.65 + rNoise(vWPos * 5.3) * 0.35;
              vec3 stone = mix(vec3(gray), diffuseColor.rgb, 0.75) * mix(vec3(0.95, 0.9, 0.84), vec3(1.25, 1.12, 0.95), vTone);
              vec3 crust = mix(vec3(0.95, 0.86, 0.5), vec3(1.15, 0.72, 0.8), step(0.5, vTone)) * gray * 1.15;
              stone = mix(stone, crust, smoothstep(0.42, 0.68, patches) * 0.85);
              float dust = smoothstep(0.72, 0.98, rockN.y + (patches - 0.5) * 0.5 - (gray - 0.25) * 0.4);
              stone = mix(stone, vec3(0.5, 0.44, 0.34) * mix(vec3(1.0), grain * 3.2, 0.6), dust * 0.35);
              diffuseColor.rgb = stone * mix(0.5, 1.0, vFoot) * ${shade.toFixed(2)};`,
            )
            .replace(
              '#include <normal_fragment_maps>',
              /* glsl */ `#include <normal_fragment_maps>
              vec3 gx = texture2D(uGrainN, grainAt.zy).xyz * 2.0 - 1.0;
              vec3 gy = texture2D(uGrainN, grainAt.xz).xyz * 2.0 - 1.0;
              vec3 gz = texture2D(uGrainN, grainAt.xy).xyz * 2.0 - 1.0;
              vec3 bump = vec3(0.0, gx.y, gx.x) * rockW.x + vec3(gy.x, 0.0, gy.y) * rockW.y + vec3(gz.x, gz.y, 0.0) * rockW.z;
              normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz * 0.9);`,
            )
        },
      })
    })
}

const OVERGROWTH = /* glsl */ `
              float rockLight = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
              float mossSpots = texture2D(uGrainC, vWPos.xz * 0.19 + vWPos.y * 0.07).g * 6.8;
              float pinkSpots = texture2D(uGrainC, vec2(vWPos.x + vWPos.z, vWPos.y * 1.3) * 0.16 + 0.4).g * 6.8;
              float moss = smoothstep(0.05, 0.75, rockN.y + (mossSpots - 1.0) * 0.6);
              float pink = (1.0 - moss) * smoothstep(0.85, 1.25, pinkSpots);
              diffuseColor.rgb = mix(diffuseColor.rgb, rockLight * vec3(0.9, 0.98, 0.52), moss * 0.6);
              diffuseColor.rgb = mix(diffuseColor.rgb, rockLight * vec3(1.5, 0.84, 1.02), pink * 0.8);`

/** Vật liệu cho đá dựng sẵn. Mặt úp xuống và lòng hang nhận ánh nắng dội từ cát nên khuất mà vẫn đọc được vân */
export function bakedRock(key: string, grain: RockGrain, { sandLine, footing, glint = 1, overgrown = false }: BakedLook) {
  return (material: THREE.MeshStandardMaterial) =>
    once(material, key, (copy) =>
      underwater(copy, {
        key: `baked-${key}`,
        patch: (shader) => {
          shader.uniforms.uGrainC = { value: grain.color }
          shader.uniforms.uGrainN = { value: grain.normal }
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vRockN; varying float vTone; varying float vRise; varying float vFoot;')
            .replace(
              '#include <begin_vertex>',
              /* glsl */ `#include <begin_vertex>
              mat4 rockMatrix = modelMatrix;
              #ifdef USE_INSTANCING
                rockMatrix = modelMatrix * instanceMatrix;
              #endif
              vRockN = mat3(rockMatrix) * normal;
              vTone = fract(sin(dot(rockMatrix[3].xz, vec2(12.99, 78.23))) * 437.5);
              vRise = max(position.y - ${sandLine.toFixed(3)}, 0.0) * length(rockMatrix[1].xyz);
              vFoot = smoothstep(${(sandLine - 0.02).toFixed(3)}, ${(sandLine + footing).toFixed(3)}, position.y);`,
            )
          shader.fragmentShader = shader.fragmentShader
            .replace('exp(-uwDepth * 0.05))', `exp(-uwDepth * 0.05) * ${glint.toFixed(2)})`)
            .replace('#include <common>', '#include <common>\nvarying vec3 vRockN; varying float vTone; varying float vRise; varying float vFoot;\nuniform sampler2D uGrainC, uGrainN;')
            .replace(
              '#include <map_fragment>',
              /* glsl */ `#include <map_fragment>
              vec3 rockN = normalize(vRockN);
              vec3 rockW = pow(abs(rockN), vec3(4.0)); rockW /= rockW.x + rockW.y + rockW.z;
              vec3 grainAt = vWPos * ${overgrown ? '0.75' : '2.3'};
              vec3 grain = texture2D(uGrainC, grainAt.zy).rgb * rockW.x + texture2D(uGrainC, grainAt.xz).rgb * rockW.y + texture2D(uGrainC, grainAt.xy).rgb * rockW.z;
              // đứng sát thì ảnh nướng bị phóng to: vân mịn hiện dần từ 4 m trở lại
              vec3 fineAt = vWPos * 7.9 + 0.37;
              float fine = dot(vec3(texture2D(uGrainC, fineAt.zy).g, texture2D(uGrainC, fineAt.xz).g, texture2D(uGrainC, fineAt.xy).g), rockW) * 6.8;
              float close = smoothstep(4.0, 0.9, length(vViewPosition));
              diffuseColor.rgb *= mix(1.0, clamp(fine, 0.25, 1.9), 0.55 * close);
              diffuseColor.rgb *= mix(vec3(1.0), grain * vec3(5.4, 6.8, 9.9), ${overgrown ? '0.7' : '0.38'}) * mix(vec3(0.9, 0.93, 0.95), vec3(1.08, 1.02, 0.94), vTone);
${overgrown ? OVERGROWTH : ''}
              // bụi cát dồn ở chân đá
              diffuseColor.rgb = mix(vec3(0.42, 0.36, 0.26) * mix(1.0, grain.g * 6.8, 0.5), diffuseColor.rgb, mix(0.5, 1.0, vFoot));`,
            )
            .replace(
              '#include <normal_fragment_maps>',
              /* glsl */ `#include <normal_fragment_maps>
              vec3 gx = texture2D(uGrainN, grainAt.zy).xyz * 2.0 - 1.0;
              vec3 gy = texture2D(uGrainN, grainAt.xz).xyz * 2.0 - 1.0;
              vec3 gz = texture2D(uGrainN, grainAt.xy).xyz * 2.0 - 1.0;
              vec3 bump = vec3(0.0, gx.y, gx.x) * rockW.x + vec3(gy.x, 0.0, -gy.y) * rockW.y + vec3(gz.x, gz.y, 0.0) * rockW.z;
              normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz * ${overgrown ? '1.1' : 'mix(0.45, 0.7, close)'});`,
            )
            .replace(
              '#include <emissivemap_fragment>',
              /* glsl */ `#include <emissivemap_fragment>
              // nắng dội từ cát: mạnh ở mặt úp xuống và sát đáy, tắt dần lên cao
              float facing = 0.5 - 0.5 * inverseTransformDirection(normal, viewMatrix).y;
              totalEmissiveRadiance += diffuseColor.rgb * vec3(0.62, 0.56, 0.44) * sunAtDepth(max(-vWPos.y, 0.0)) * facing * mix(0.35, 1.0, exp(-vRise * 1.1));`,
            )
        },
      }),
    )
}

// Chỗ ốc hương nằm (SHELLS trong world.ts) và lạch cát trước thuyền: không được mọc gì đè lên
const CLEARINGS: [number, number][] = [
  [2.2, 4.2], [3.4, 5.6], [1.2, 6.4], [4.1, 6.9], [-3.1, 6.2], [-4.4, 8.1], [7.9, 12.45], [-8.3, 14.7],
  [5.5, 15.5], [-2.2, 17.4], [9.5, 24.2], [-10.5, 27], [14, 29], [3.4, 31.5],
]

interface Spread {
  count: number
  halfWidth: number
  from: number
  to: number
  accept: (x: number, z: number, mask: number) => boolean
}

/** Lối nhìn vào cửa hang dài 5 m phải thoáng để thấy tôm, càng xa cửa càng rộng */
function blocksMouth(den: DenSpot, x: number, z: number, radius: number) {
  const ahead = (x - den.x) * Math.sin(den.yaw) + (z - den.z) * Math.cos(den.yaw)
  const aside = Math.abs((x - den.x) * Math.cos(den.yaw) - (z - den.z) * Math.sin(den.yaw))
  return ahead > 0 && ahead < 5 + radius && aside < 0.9 + ahead * 0.2 + radius
}

/** Chỗ trống: không đè lên hang, ốc hay ngay dưới thuyền */
function isClear(x: number, z: number, radius: number, dens: DenSpot[]) {
  // khối rạn có hang (src/hero) rộng chừng 7 m, tâm lùi sau cửa hang 1,2 m
  const nearDen = dens.some((den) => Math.hypot(den.x - Math.sin(den.yaw) * 1.2 - x, den.z - Math.cos(den.yaw) * 1.2 - z) < 3.4 + radius)
  const blocksDen = dens.some((den) => blocksMouth(den, x, z, radius))
  const onShells = CLEARINGS.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.55 + radius)
  const underBoat = Math.hypot(x - 0.8, z - 2) < 2.4 + radius
  return !nearDen && !blocksDen && !onShells && !underBoat
}

function pickSpots(site: Site, random: Random, { count, halfWidth, from, to, accept }: Spread) {
  const spots: [number, number][] = []
  for (let tries = 0; spots.length < count && tries < count * 40; tries++) {
    const x = (random() * 2 - 1) * halfWidth
    const z = from + random() * (to - from)
    if (accept(x, z, site.mask(x, z))) spots.push([x, z])
  }
  return spots
}

const namedChildren = (root: THREE.Object3D, pattern: RegExp) => {
  const found: THREE.Object3D[] = []
  root.traverse((node) => {
    if (pattern.test(node.name)) found.push(node)
  })
  return found
}

const firstMesh = (root: THREE.Object3D) => namedChildren(root, /^/).find((node) => (node as THREE.Mesh).isMesh) as THREE.Mesh | undefined

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)]

/** Xếp vài quả cầu dọc trục dài nhất, đỉnh cầu ngang đỉnh đá */
export function obstacleFor(node: THREE.Object3D, matrix: THREE.Matrix4): Obstacle[] {
  const box = new THREE.Box3().setFromObject(node)
  const size = box.getSize(new THREE.Vector3())
  const scale = new THREE.Vector3().setFromMatrixScale(matrix).x
  const radius = Math.min(size.x, size.z) * 0.46
  const center = box.getCenter(new THREE.Vector3())
  center.y = Math.min(center.y, box.max.y - radius)
  const longest = Math.max(size.x, size.y, size.z)
  const axis = AXES[size.toArray().indexOf(longest)]
  const reach = Math.max(0, longest / 2 - radius)
  const steps = Math.min(6, Math.ceil(reach / radius) + 1)
  return Array.from({ length: steps }, (_, i) => {
    const t = steps === 1 ? 0 : (i / (steps - 1)) * 2 - 1
    return { center: center.clone().addScaledVector(axis, t * reach).applyMatrix4(matrix), radius: radius * scale }
  })
}

/** Đá dựng riêng cho rạn: ba bản trong một cặp file, mỗi bản giữ vật liệu riêng vì UV khác nhau */
async function loadReefStone(name: string) {
  const [near, far] = await Promise.all([0, 1].map((level) => loadOptional(`env/rock/ran_${name}_lod${level}.glb`)))
  const root = new THREE.Group()
  if (near) root.add(...near.scene.children)
  if (far) root.add(...far.scene.children)
  return root
}

/** Các file _lod0, _lod1 gom về một root, tên theo lối <name>, <name>_lod1, dùng chung vật liệu bản gần */
async function loadRock(name: string, file: string) {
  const files = await Promise.all([0, 1].map((level) => loadOptional(`env/rock/${file}_lod${level}.glb`)))
  const root = new THREE.Group()
  const nodes = files.map((gltf) => gltf?.scene).filter((node) => node !== undefined)
  nodes.forEach((node, level) => {
    node.name = level === 0 ? name : `${name}_lod1`
    root.add(node)
  })
  return root
}

/** Gắn bản rất xa vào root, mượn vật liệu của bản gần */
function addFarLevel(root: THREE.Object3D, source: THREE.Object3D | undefined) {
  const near = firstMesh(root)
  if (!source || !near) return
  const mesh = new THREE.Mesh((source as THREE.Mesh).geometry, near.material)
  mesh.name = source.name
  root.add(mesh)
}

interface StoneKind {
  name: string
  /** bề ngang và phần chân chìm trong cát của model, mét */
  width: number
  sink: number
  shade: number
}

const PEBBLE: StoneKind = { name: 'boulder', width: 1.37, sink: BOULDER_SINK, shade: 1 }
/** nhỏ hơn chừng này, tính bằng mét, thì dùng lưới cuội */
const PEBBLE_SIZE = 0.5
// đá tảng rạn xếp lớp, cùng bộ với khối rạn có hang. Model cao hơn tảng tròn nên hạ bớt khi kéo cao
const REEF_STONE: StoneKind = { name: 'tang_a', width: 1.85, sink: 0.25, shade: 1 }

const stoneLook = ({ name, sink, shade }: StoneKind, grain: RockGrain) => reefRock(name, grain, { sandLine: sink, footing: 0.16, shade, scan: 1 })

interface Boulder {
  x: number
  z: number
  /** bề ngang thật tính bằng mét */
  size: number
  yaw: number
  /** kéo cao so với model gốc vốn dẹt */
  tall: number
  kind: StoneKind
}

/** Đá tảng: vùi chân trong cát */
function boulderMatrix(site: Site, { x, z, size, yaw, tall, kind }: Boulder) {
  const scale = size / kind.width
  return groundMatrix(site, x, z, scale, yaw, kind.sink * scale * tall, 0.7).scale(new THREE.Vector3(1, tall, 1))
}

// Mấy tảng đặt tay quanh tầm nhìn đầu tiên dưới thuyền: x, z, bề ngang, góc xoay
const HERO_BOULDERS: [number, number, number, number][] = [
  [-2.6, 9.8, 2.6, 0.4], [-1, 10.6, 1.4, 1.9], [-3.6, 11.6, 1.9, 2.4], [1.2, 11.8, 2, 2.8], [2.2, 12.6, 1.1, 0.6],
  [4.1, 4.3, 1.05, 2.6], [4.9, 4.9, 0.6, 0.9], [-2.3, 4.5, 1.15, 0.5], [-3, 5, 0.6, 1.8], [-0.7, 7.1, 0.9, 2.2], [6.9, 7.6, 1.5, 1.1], [7.6, 9.1, 2.4, 2.2], [-5.6, 5.4, 1.7, 0.9], [-6.9, 6.6, 2.5, 2.7], [-1.3, 4.6, 0.3, 1.2],
  [-1.6, 5.3, 0.2, 2.1], [0.1, 8.1, 0.45, 0.3], [-0.4, 8.6, 0.75, 1.4], [0.9, 16.8, 3.4, 0.3],
  [-5.8, 15.6, 3.1, 1.3], [7.9, 16.4, 2.8, 2.5], [-9.2, 9.4, 3, 0.2], [9.8, 13.2, 2.2, 1.7], [-3.4, 14, 1.2, 0.8],
  [5.8, 22.4, 4.8, 0.12], [-6.6, 21.8, 4.8, -0.25],
]

// Vách lớn làm bóng mờ phía xa: x, z, tỉ lệ, góc xoay
const CLIFFS: [number, number, number, number][] = [
  [-20, 15, 0.62, 1.25], [20, 11, 0.66, -1.1], [7.05, 34.9, 0.6, 0.3], [-13.1, 31.65, 0.56, -0.2],
  [25, 27, 0.8, -0.8], [-26, 34, 0.85, 0.9], [2, 50, 1, 0.1], [24, 50, 0.9, -0.5], [-20, 53, 0.95, 0.4], [14, -13, 0.6, 2.7], [-13, -14, 0.62, 3.5],
]

/** Cụm đá: một tảng chính, vài tảng vừa tựa vào và đá cuội rải quanh */
function outcrop(random: Random, x: number, z: number): Boulder[] {
  const main = 1.3 + random() ** 1.6 * 2.6
  const around = (size: number, away: number): Boulder => {
    const angle = random() * 6.28
    return { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away, size, yaw: random() * 6.28, tall: 0.6 + random() * 0.5, kind: REEF_STONE }
  }
  const middle = Array.from({ length: 2 + Math.floor(random() * 3) }, () => around(main * (0.3 + random() * 0.35), main * (0.5 + random() * 0.3)))
  const pebbles = Array.from({ length: 4 + Math.floor(random() * 5) }, () => around(0.15 + random() ** 2 * 0.5, main * (0.6 + random() * 0.8)))
  const core = {
    x,
    z,
    size: main,
    yaw: random() * 6.28,
    tall: 0.7 + random() * 0.5,
    kind: REEF_STONE,
  }
  return [core, ...middle, ...pebbles]
}

function placeBoulders(site: Site, random: Random, dens: DenSpot[]) {
  const heroes = HERO_BOULDERS.map(([x, z, size, yaw]) => ({ x, z, size, yaw, tall: 0.85, kind: REEF_STONE }))
  const centers = pickSpots(site, random, { count: 62, halfWidth: 33, from: -10, to: 60, accept: (_x, _z, mask) => mask > 0.3 || random() < 0.1 })
  const groups = centers.flatMap(([x, z]) => outcrop(random, x, z))
  const gravel = pickSpots(site, random, { count: 420, halfWidth: 32, from: -10, to: 58, accept: () => true })
  const pebbles = gravel.map(([x, z]) => ({ x, z, size: 0.07 + random() ** 3 * 0.45, yaw: random() * 6.28, tall: 0.7 + random() * 0.4, kind: REEF_STONE }))
  return [...heroes, ...groups, ...pebbles].filter(({ x, z, size }) => isClear(x, z, size / 2, dens))
}

/** Chung cho mọi mức: điện thoại phải thấy đủ số bụi như máy tính, chỉ dùng lưới nhẹ hơn */
const CORAL_REACH = 60

interface CoralKind {
  name: string
  scale: number
  soft: boolean
  palette: THREE.Color[]
  /** phần gốc chìm xuống, mét trên model */
  sink: number
  reach?: number
}

const CORALS: CoralKind[] = [
  { name: 'staghorn', scale: 1.15, soft: false, palette: paletteOf(HARD_CORAL), sink: 0.03 },
  { name: 'brain_coral', scale: 0.55, soft: false, palette: paletteOf(['#c9a06a', '#a98a5c', '#9c8fb0']), sink: 0.03 },
  { name: 'table_coral', scale: 0.9, soft: false, palette: paletteOf(HARD_CORAL, 0.12, 1.8), sink: 0.03 },
  { name: 'sea_fan', scale: 0.85, soft: true, palette: paletteOf(['#c2452f', '#8d3f8c', '#d98a2b'], 0.25, 2.5), sink: 0.03 },
  { name: 'tube_sponge', scale: 0.9, soft: true, palette: paletteOf(['#b06fc4', '#d9a532', '#c4654a']), sink: 0.03 },
  { name: 'soft_coral', scale: 1.1, soft: true, palette: paletteOf(['#d99aa8', '#c9b77a', '#b98fc0']), sink: 0.03 },
  // chìm sâu để giấu lõi
  { name: 'plate_coral', scale: 1.1, soft: false, palette: paletteOf(['#b88a5a', '#8f9a6a', '#a47a98']), sink: 0.1 },
  // lá nhỏ, xa vài mét là vỡ thành chấm nên ẩn sớm
  { name: 'seaweed', scale: 1.3, soft: true, palette: paletteOf(['#b5a860', '#a8965a']), sink: 0.02, reach: 14 },
]
// san hô sừng hươu là loài chính như ảnh mẫu, các loài khác xen vào
const MAIN_KINDS = [0, 0, 0, 1, 2, 4, 5, 6]

interface Coral {
  kind: number
  color: THREE.Color
  matrix: THREE.Matrix4
}

/** Lưới tạm để dò độ cao mặt đá, không đưa vào cảnh */
function probes(node: THREE.Object3D | undefined, matrices: THREE.Matrix4[]) {
  const source = node && firstMesh(node)
  if (!source) return []
  return matrices.map((matrix) => {
    const mesh = new THREE.Mesh(source.geometry, source.material)
    mesh.matrixWorld.copy(matrix)
    return mesh
  })
}

/** Độ cao mặt trên của đá tại x, z; không có đá thì là đáy cát */
function createRockTops(site: Site, rocks: THREE.Mesh[]) {
  const ray = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  return (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, 0, z), down)
    const hit = ray.intersectObjects(rocks, false)[0]
    return Math.max(hit ? hit.point.y : -Infinity, site.height(x, z))
  }
}

/** Vật nằm trọn trong lòng vách thì không ai thấy: gốc và ngọn đều ở trong khối kín */
function createBuriedTest(cliff: THREE.Object3D, matrices: THREE.Matrix4[]) {
  const rocks = probes(cliff.getObjectByName('cliff_lod2'), matrices)
  const solidRock = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  rocks.forEach((rock) => (rock.material = solidRock))
  const ray = new THREE.Raycaster()
  const up = new THREE.Vector3(0, 1, 0)
  const isInside = (point: THREE.Vector3) => {
    ray.set(point, up)
    return rocks.some((rock) => ray.intersectObject(rock, false).length % 2 === 1)
  }
  return (matrix: THREE.Matrix4, height: number) =>
    [0.1, height].every((y) => isInside(new THREE.Vector3(0, y, 0).applyMatrix4(matrix)))
}

/** Đá vụn lở xuống chân vách, dồn thành từng đám */
function placeScree(random: Random, dens: DenSpot[]): Boulder[] {
  return CLIFFS.flatMap(([x, z, scale, yaw]) =>
    Array.from({ length: 6 }, () => random() * 6.28).flatMap((heap) =>
      Array.from({ length: 4 }, (): Boulder => {
        const angle = heap + (random() - 0.5) * 0.5
        const out = 1.02 + random() * 0.18
        const side = Math.cos(angle) * 10 * out * scale
        const front = (Math.sin(angle) * 3.6 * out - 1.1) * scale
        return {
          x: x + Math.cos(yaw) * side + Math.sin(yaw) * front,
          z: z - Math.sin(yaw) * side + Math.cos(yaw) * front,
          size: 0.16 + random() ** 2 * 0.7,
          yaw: random() * 6.28,
          tall: 0.7 + random() * 0.4,
          kind: REEF_STONE,
        }
      }),
    ),
  ).filter(({ x, z }) => isClear(x, z, 0.1, dens))
}

interface ClusterSpot {
  x: number
  z: number
  count: number
  main?: number
}

/** Cụm san hô: một loài chính, xen loài khác, nhỏ dần ra mép */
function coralCluster(
  random: Random,
  topOf: (x: number, z: number) => number,
  { x, z, count, main = MAIN_KINDS[Math.floor(random() * MAIN_KINDS.length)] }: ClusterSpot,
  accept: (x: number, z: number) => boolean,
) {
  const corals: Omit<Coral, 'color'>[] = []
  for (let i = 0; i < count; i++) {
    const kind = random() < 0.65 ? main : Math.floor(random() * CORALS.length)
    const angle = random() * 6.28
    const away = Math.sqrt(i) * 0.33
    const size = (1.3 - 0.06 * i) * (0.55 + random() * 0.6) * CORALS[kind].scale
    const cx = x + Math.cos(angle) * away
    const cz = z + Math.sin(angle) * away
    if (!accept(cx, cz)) continue
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler((random() - 0.5) * 0.3, random() * 6.28, (random() - 0.5) * 0.3))
    const position = new THREE.Vector3(cx, topOf(cx, cz) - CORALS[kind].sink * size, cz)
    corals.push({ kind, matrix: new THREE.Matrix4().compose(position, turn, new THREE.Vector3(size, size, size)) })
  }
  return corals
}

// Cụm san hô đặt tay trong tầm nhìn đầu tiên
const HERO_CORALS: [number, number][] = [[4.4, 5.3], [3.4, 4.3], [-1.9, 5.4], [-2.6, 7.6], [1.4, 9.4], [5.9, 6.2], [-0.2, 11.2], [-0.6, 7.9], [-4.1, 6.4]]

function placeCorals(site: Site, random: Random, boulders: Boulder[], topOf: (x: number, z: number) => number, dens: DenSpot[]) {
  const accept = (x: number, z: number) => isClear(x, z, 0.1, dens)
  const heroes = HERO_CORALS.flatMap(([x, z]) => coralCluster(random, topOf, { x, z, count: 11, main: 0 }, accept))
  // phần lớn cụm bám quanh chân và trên lưng đá to
  const onRocks = boulders.filter(({ size }) => size > 1.2).flatMap(({ x, z, size }) => {
    const angle = random() * 6.28
    const away = size * (0.15 + random() * 0.5)
    return coralCluster(random, topOf, { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away, count: 5 + Math.floor(random() * 7) }, accept)
  })
  const meadow = pickSpots(site, random, { count: 42, halfWidth: 30, from: -8, to: 58, accept: (_x, _z, mask) => mask > 0.2 })
  const loose = meadow.flatMap(([x, z]) => coralCluster(random, topOf, { x, z, count: 4 + Math.floor(random() * 8) }, accept))
  // màu bốc bằng dãy số riêng ngay lúc trồng, nên mọi mức đồ họa ra cùng một rạn
  const dye = seeded(43)
  return [...heroes, ...onRocks, ...loose].map((coral): Coral => ({ ...coral, color: pickTint(dye, CORALS[coral.kind].palette) }))
}

/** Cỏ mọc thành bãi trên cát, viền bãi theo nhiễu chứ không rải đều */
function placeGrass(site: Site, random: Random, dens: DenSpot[]) {
  const accept = (x: number, z: number, mask: number) =>
    mask < 0.5 && noise2(x * 0.13 + 30, z * 0.13) > 0.28 + random() * 0.3 && isClear(x, z, 0, dens)
  return pickSpots(site, random, { count: 1500, halfWidth: 30, from: -8, to: 58, accept }).map(([x, z]) =>
    groundMatrix(site, x, z, 0.6 + random() * 0.8, random() * 6.28, 0.02, 0.4),
  )
}

async function loadCorals(quality: Quality) {
  const [lighter, ...roots] = await Promise.all([loadSet('hero/reef-lod.glb'), ...CORALS.map(({ name }) => loadCoral(name))])
  // model mới đã có sẵn bản rất xa của nó
  roots.forEach((root, i) => !hasOwnFar(CORALS[i].name) && addFarLevel(root, lighter.getObjectByName(`${CORALS[i].name}_lod3`)))
  if (quality === 'low') roots.forEach((root, i) => root.getObjectByName(`${CORALS[i].name}_lod3`) && dropHeaviest(root, CORALS[i].name))
  return roots
}

async function createReef(site: Site, quality: Quality, dens: DenSpot[]) {
  const random = seeded(42)
  const detail = DETAIL[quality]
  const [stoneSet, lighter, cliff, corals, grain, grassModel] = await Promise.all([
    loadSet('hero/tang-ran.glb'),
    loadSet('hero/reef-lod.glb'),
    loadReefStone('cliff'),
    loadCorals(quality),
    loadGrain(),
    loadOptional('env/seagrass.glb'),
  ])
  const boulders = placeBoulders(site, random, dens)
  const cliffs = CLIFFS.map(([x, z, scale, yaw]) => groundMatrix(site, x, z, scale, yaw, CLIFF_SINK * scale, 0))
  const isBuried = createBuriedTest(cliff, cliffs)
  const stones = boulders.map((stone) => ({ size: stone.size, matrix: boulderMatrix(site, stone) })).filter(({ matrix }) => !isBuried(matrix, 1))
  const bigStones = (minSize: number) => stones.filter(({ size }) => size > minSize).map(({ matrix }) => matrix)
  const scree = placeScree(seeded(44), dens).map((stone) => boulderMatrix(site, stone))
  const pebbles = [...stones.filter(({ size }) => size <= PEBBLE_SIZE).map(({ matrix }) => matrix), ...scree.filter((matrix) => !isBuried(matrix, 1))]
  const cells = [
    ...buildCells(stoneSet, REEF_STONE.name, bigStones(PEBBLE_SIZE), stoneLook(REEF_STONE, grain), undefined, { ...detail, middle: quality === 'high' ? detail.middle : STONE_MIDDLE }),
    ...buildCells(createPebbles(stoneSet, lighter), 'cuoi', pebbles, stoneLook(REEF_STONE, grain), undefined, { ...detail, near: 8 }),
    ...buildCells(cliff, 'cliff', cliffs, bakedRock('cliff', grain, CLIFF_BAKED), undefined, CLIFF_DETAIL[quality]),
  ]
  const topOf = createRockTops(site, probes(stoneSet.getObjectByName(`${REEF_STONE.name}_lod1`), bigStones(0.7)))
  // trồng đủ cây ở mọi mức; mức nhẹ chỉ ẩn cỏ và sỏi ở xa sớm hơn, vì `reach` tính theo cỡ vật
  const planted = placeCorals(site, random, boulders, topOf, dens).filter(({ matrix }) => !isBuried(matrix, 0.5))
  CORALS.forEach(({ name, soft, reach = CORAL_REACH }, kind) => {
    const root = corals[kind]
    if (!root) return
    const same = planted.filter((coral) => coral.kind === kind)
    const matrices = same.map((coral) => coral.matrix)
    const colors = same.map((coral) => coral.color)
    const prepare = soft ? bending(flows.zone_reef, PLANTS[name as keyof typeof PLANTS], name, '_sway') : solid
    cells.push(...buildCells(root, name, matrices, prepare, colors, { ...detail, ...CORAL_DETAIL[quality], reach, lightShadow: true, shadow: !(soft && quality === 'low') }))
  })
  // cỏ gần mắt thì điện thoại cũng dùng bản đẹp như máy tính
  const grass = placeGrass(site, random, dens).filter((matrix) => !isBuried(matrix, 0.4))
  const blades = bending(flows.zone_reef, PLANTS.grass, 'grass')
  if (grassModel) cells.push(...buildCells(grassModel.scene, 'grass', grass, blades, undefined, { ...detail, near: DETAIL.high.near, shadow: false }))

  const stoneNode = stoneSet.getObjectByName(REEF_STONE.name)!
  const obstacles = [
    ...bigStones(0.6).flatMap((matrix) => obstacleFor(stoneNode, matrix)),
    ...cliffs.flatMap((matrix) => obstacleFor(cliff, matrix)),
  ]
  return { cells, obstacles }
}

/** Đáy vịnh lạnh tạm: đá và rong lùn, cho tới khi có cảnh riêng của Vịnh Sương */
async function createColdFloor(site: Site, quality: Quality) {
  const random = seeded(91)
  const detail = DETAIL[quality]
  const [boulder, kelp, grain] = await Promise.all([loadRock('boulder', 'rock_boulder_05'), loadOptional('env/kelp.glb'), loadGrain()])
  const spread = { halfWidth: 45, from: -12, to: 60 }
  const stones = pickSpots(site, random, { ...spread, count: 150, accept: (_x, _z, mask) => mask > 0.3 || random() < 0.12 }).map(([x, z]) =>
    boulderMatrix(site, { x, z, size: 0.4 + random() ** 2 * 3, yaw: random() * 6.28, tall: 1 + random() * 0.6, kind: PEBBLE }),
  )
  const cells = buildCells(boulder, 'boulder', stones, stoneLook(PEBBLE, grain), undefined, detail)
  if (kelp) {
    const weeds = pickSpots(site, random, { ...spread, count: 60, accept: (_x, _z, mask) => mask > 0.35 }).map(([x, z]) =>
      groundMatrix(site, x, z, 0.7 + random() * 0.6, random() * 6.28, 0.03, 0.3),
    )
    const sway = bending(flows.zone_fjord, PLANTS.kelp_short, 'kelp_short')
    cells.push(...buildCells(kelp.scene, 'kelp_short', weeds, sway, undefined, detail))
  }
  return { cells, obstacles: stones.flatMap((matrix) => obstacleFor(boulder, matrix)) }
}

export async function createScenery(site: Site, quality: Quality, dens: DenSpot[], cold: boolean) {
  const { cells, obstacles } = cold ? await createColdFloor(site, quality) : await createReef(site, quality, dens)
  const group = new THREE.Group()
  cells.forEach(({ near, far }) => {
    group.add(near)
    if (far) group.add(far)
  })
  const flow = cold ? flows.zone_fjord : flows.zone_reef
  let before = waterUniforms.uTime.value
  const update = (camera: THREE.Vector3) => {
    const now = waterUniforms.uTime.value
    flow.setDiver(camera.x, camera.y, camera.z, now - before)
    before = now
    showCells(cells, camera)
  }
  return { group, cells, obstacles, update }
}
