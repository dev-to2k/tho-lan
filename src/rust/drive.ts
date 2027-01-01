// Cho lõi Rust điều khiển đàn cá và rạn của cảnh three.js có sẵn: Rust tính, chỗ này chép danh sách vẽ lên InstancedMesh.
import * as THREE from 'three'
import type { Obstacle } from '../engine/player'
import type { School } from '../world/fish'
import type { Motion } from '../world/motion'
import type { ParticleSource } from '../world/particles'
import { CAPACITY, createFadeMesh } from '../world/crossfade'
import { detailScale, needsFade, SWAY_MARGIN, trianglesOf, VIEW_MARGIN, viewMatrix, type Cell, type Item } from '../world/scatter'
import type { ZoneId } from '../game/types'
import type { Site } from '../world/terrain'
import { Core, ITEM_FLOATS, type GroundGrid } from './core'
import wasmUrl from './core.wasm?url&inline'
import { decode } from './decode'
import { createRustMotion } from './motion'
import { createRustPreyRules } from './prey'
import { createRustSite } from './site'
import { RustSolids } from './solids'

const GROUND_STEP = 0.5

declare global {
  /** vite.config.ts đặt lúc dựng: engine riêng thay three.js */
  var OWN_ENGINE: boolean | undefined
}

/** Nơi cảnh được vẽ: nhánh của vùng lặn và renderer đang vẽ nó */
export interface Stage {
  renderer: THREE.WebGLRenderer
  group: THREE.Object3D
}

/** Bốn số phụ của mỗi bản sao: màu riêng, nhịp bơi, hoặc màu kèm độ tan của cây đang đổi mức */
type Extra = 'color' | 'swim' | 'fade'
const ATTRIBUTE = { color: undefined, swim: 'aSwim', fade: 'aFade' }

/** Chỗ nhận instance của một mức chi tiết */
interface Target {
  meshes: THREE.InstancedMesh[]
  matrix: THREE.InstancedBufferAttribute
  extra: THREE.InstancedBufferAttribute | null
}

const buffer = (count: number, size: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage)

/** Các mesh con cùng một mức dùng chung bộ đệm, chỉ gửi lên card một lần */
function createTarget(meshes: THREE.InstancedMesh[], capacity: number, extraName: Extra | null): Target {
  const matrix = buffer(capacity, 16)
  const extra = extraName && buffer(capacity, 4)
  const attribute = extraName && ATTRIBUTE[extraName]
  for (const mesh of meshes) {
    mesh.instanceMatrix = matrix
    mesh.count = 0
    if (extra && extraName !== 'swim') mesh.instanceColor = extra
    if (extra && attribute) mesh.geometry.setAttribute(attribute, extra)
  }
  return { meshes, matrix, extra }
}

/** Ngưỡng đổi mức tính sẵn cho từng vật, cùng công thức với levelAt trong scatter.ts */
function packItems(items: Item[], limitsOf = (item: Item) => item.limits) {
  const packed = new Float32Array(items.length * ITEM_FLOATS)
  items.forEach((item, i) => {
    const at = i * ITEM_FLOATS
    packed.set(item.matrix.elements, at)
    packed.set(item.color ? [item.color.r, item.color.g, item.color.b, 1] : [1, 1, 1, 1], at + 16)
    const { near, middle, reach } = limitsOf(item)
    packed.set([item.center.x, item.center.y, item.center.z, item.radius, near, middle, reach], at + 20)
  })
  return packed
}

/** Lưới độ cao đáy vừa đủ rộng cho mọi đàn cá */
function sampleGround(site: Site, schools: School[]): GroundGrid {
  const box = new THREE.Box2()
  for (const { flock } of schools) {
    const { center, roam, spread } = flock.spec
    const reach = roam * 1.3 + spread + 4
    box.expandByPoint(new THREE.Vector2(center[0] - reach, center[2] - reach))
    box.expandByPoint(new THREE.Vector2(center[0] + reach, center[2] + reach))
  }
  const columns = Math.ceil((box.max.x - box.min.x) / GROUND_STEP) + 1
  const rows = Math.ceil((box.max.y - box.min.y) / GROUND_STEP) + 1
  const heights = Float32Array.from({ length: columns * rows }, (_, i) =>
    site.height(box.min.x + (i % columns) * GROUND_STEP, box.min.y + Math.floor(i / columns) * GROUND_STEP),
  )
  return { x: box.min.x, z: box.min.y, step: GROUND_STEP, columns, rows, heights }
}

function show({ meshes, matrix, extra }: Target, instances: Float32Array, extras: Float32Array, first: number, count: number) {
  for (const [target, source] of [[matrix, instances], [extra, extras]] as const) {
    if (!target) continue
    const size = target.itemSize
    target.array.set(source.subarray(first * size, (first + count) * size))
    target.clearUpdateRanges()
    target.addUpdateRange(0, count * size)
    target.needsUpdate = true
  }
  for (const mesh of meshes) {
    mesh.count = count
    mesh.visible = true
  }
}

/** Lõi riêng cho một vùng lặn, site thay cho createSite() */
export async function openCore(zone: ZoneId) {
  const core = await Core.load(decode(wasmUrl))
  return { core, site: createRustSite(core, zone), solids: new RustSolids(core) }
}
export type RustCore = Awaited<ReturnType<typeof openCore>>

/** Lưới của game nhận các bản sao của một lô, theo mức chi tiết */
interface Batch {
  batch: number
  levels: THREE.InstancedMesh[][]
  extra?: Extra
  shadowOnly?: boolean
  capacity: number
}

/** Chép danh sách vẽ lên InstancedMesh cho three.js */
function createCopier(core: Core, batches: Batch[]) {
  const targets = new Map<number, Target>()
  for (const { batch, levels, extra = null, capacity } of batches) {
    levels.forEach((meshes, level) => targets.set(batch * 4 + level, createTarget(meshes, capacity, extra)))
  }
  const all = [...targets.values()].flatMap(({ meshes }) => meshes)
  // khung đầu vẽ một cây cỡ 0 để dịch shader tan dần lúc còn màn hình tải
  const unseen = batches.flatMap(({ levels, extra }) => (extra === 'fade' ? levels.flat() : []))
  return (time: number, dt: number, camera: THREE.Vector3) => {
    const { draws, instances, extras } = core.frame(time, dt, [camera.x, camera.y, camera.z], viewMatrix.elements, VIEW_MARGIN)
    for (const mesh of all) {
      mesh.count = 0
      mesh.visible = false // three.js vẫn tốn công cho mesh rỗng
    }
    for (const mesh of unseen.splice(0)) {
      mesh.count = 1
      mesh.visible = true
    }
    for (let at = 0; at < draws.length; at += 8) {
      show(targets.get(draws[at])!, instances, extras, draws[at + 4], draws[at + 5])
    }
  }
}

/** Engine riêng đọc thẳng bộ nhớ của Rust, không chép */
async function openView(core: Core, batches: Batch[], { renderer, group }: Stage) {
  if (!globalThis.OWN_ENGINE) return null
  const { OwnEngineView } = await import('./ownEngine')
  // game chỉ tạo màu riêng ở khung đầu tiên, còn engine hỏi ngay lúc này để chọn shader; số thật nó đọc từ Rust
  for (const { levels, extra } of batches) if (extra && extra !== 'swim') levels.flat().forEach((mesh) => (mesh.instanceColor ??= buffer(1, 4)))
  const still = batches.map(({ batch, levels, extra, shadowOnly }) => ({ batch, levels, shadowOnly, extra: extra && ATTRIBUTE[extra] }))
  return new OwnEngineView(renderer, group, core, still)
}

/** update thay cho scenery.update và fish.update, prey thay cho preyRules, motion thay cho các lớp cử động */
export async function driveWithRust({ core, site }: RustCore, cellLists: Cell[][], schools: School[], obstacles: Obstacle[], stage: Stage) {
  const batches: Batch[] = []

  const scenery: number[] = []
  for (const cell of cellLists.flat()) {
    const batch = core.addBatch(cell.levels.length, packItems(cell.items))
    scenery.push(batch)
    batches.push({ batch, levels: cell.levels, extra: cell.items[0].color ? 'color' : undefined, capacity: cell.items.length })
    const isFading = needsFade(cell)
    const fades = core.smoothBatch(batch, SWAY_MARGIN, isFading)
    if (isFading) {
      const levels = cell.levels.map((meshes) => meshes.map((mesh) => createFadeMesh(mesh, buffer(CAPACITY, 4))))
      batches.push({ batch: fades, levels, extra: 'fade', capacity: CAPACITY })
    } else core.setTriangles(batch, cell.levels.map(trianglesOf))
    if (cell.shadows.length === 0) continue
    const casters = core.addBatch(cell.shadows.length, packItems(cell.items, (item) => item.shadowLimits))
    batches.push({ batch: casters, levels: cell.shadows, shadowOnly: true, capacity: cell.items.length })
  }
  if (schools.length > 0) core.setGround(sampleGround(site, schools))
  core.setRocks(Float32Array.from(obstacles.flatMap(({ center, radius }) => [center.x, center.y, center.z, radius])))
  for (const { flock, levels, seed, detailDistance, drawDistance } of schools) {
    const batch = core.addSchool({ ...flock.spec, seed, levels: levels.length, detail: detailDistance, reach: drawDistance })
    batches.push({ batch, levels: levels.map(({ mesh }) => [mesh]), extra: 'swim', capacity: flock.spec.count })
  }

  const view = await openView(core, batches, stage)
  const copy = view ?? { update: createCopier(core, batches) }
  cellLists.forEach((cells) => (cells.length = 0)) // Rust đã giữ các vật này, showCells khỏi chọn lại lần nữa
  let scaled = 1
  const update = (time: number, dt: number, camera: THREE.Vector3) => {
    if (scaled !== detailScale) {
      scaled = detailScale
      scenery.forEach((batch) => core.setDetailScale(batch, scaled)) // như showCells: bóng đổ không co theo
    }
    copy.update(time, dt, camera)
  }
  const bubbles: ParticleSource = { emit: core.emitBubbles.bind(core), update: core.updateBubbles.bind(core) }
  const sand: ParticleSource = { emit: core.emitSand.bind(core), update: core.updateSand.bind(core) }
  return { update, view, bubbles, sand, prey: createRustPreyRules(core), motion: (original: Motion) => createRustMotion(core, original) }
}
