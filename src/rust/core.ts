// Lớp nối với lõi Rust (rust/src). Nạp cảnh một lần, rồi mỗi khung hình đúng một lần gọi frame().
// Bố cục hai vùng nhớ: rust/src/frame.rs

import type { Point } from '../world/prey'

interface Exports {
  memory: WebAssembly.Memory
  create(): number
  alloc(floats: number): number
  input(core: number): number
  frame(core: number): number
  set_ground(core: number, x: number, z: number, step: number, columns: number, rows: number, data: number): void
  set_site(core: number, zone: number, count: number, data: number): void
  site_height(core: number, x: number, z: number): number
  site_mask(core: number, x: number, z: number): number
  emit_bubbles(core: number, x: number, y: number, z: number, count: number, spread: number): void
  emit_sand(core: number, x: number, y: number, z: number, count: number, spread: number): void
  update_bubbles(core: number, dt: number, time: number): number
  update_sand(core: number, dt: number): number
  add_batch(core: number, levels: number, castsShadow: number, count: number, data: number): number
  set_detail_scale(core: number, batch: number, scale: number): void
  add_solid_shape(core: number, floats: number, data: number): number
  add_solids(core: number, shape: number, group: number, count: number, data: number): void
  set_solids_here(core: number, group: number, isHere: number): void
  solid_body(core: number): number
  push_solids(core: number, radius: number): void
  gather_solids(core: number, x: number, y: number, z: number, reach: number): void
  solid_clearance(core: number, x: number, y: number, z: number, limit: number, onlyNear: number): number
  set_triangles(core: number, batch: number, a: number, b: number, c: number, d: number): void
  smooth_batch(core: number, batch: number, margin: number, fades: number): number
  add_school(core: number, seed: number, levels: number, castsShadow: number, detail: number, reach: number, count: number, length: number, x: number, y: number, z: number, roam: number, spread: number, speed: number, align: number, shy: number): number
  set_rocks(core: number, count: number, data: number): void
  set_flow(core: number, depth: number, currentX: number, currentZ: number, eddies: number, count: number, data: number): void
  prey_row(core: number): number
  add_prey_kind(core: number, data: number): number
  prey_update(core: number, kind: number, dt: number): number
  prey_poke(core: number, kind: number): void
  prey_scare(core: number, kind: number): void
  prey_grab(core: number, kind: number): number
  add_mover(core: number, kind: number, motion: number, walkSpeed: number): number
  mover_update(core: number, mover: number, dt: number): void
  add_nodes(core: number, parent: number, count: number, data: number): number
  set_node(core: number, node: number, path: number, x: number, y: number, z: number, w: number): void
  add_rig(core: number, floats: number, data: number): number
  add_animator(core: number, rig: number, root: number): number
  play(core: number, animator: number, clip: number, fade: number, looping: number, speed: number): void
  set_speed(core: number, animator: number, speed: number): void
  set_time(core: number, animator: number, time: number): void
  stop(core: number, animator: number, fade: number): void
  set_awake(core: number, animator: number, awake: number): void
  ended(core: number, animator: number): number
  add_model(core: number, levels: number, transparent: number, castsShadow: number, x: number, y: number, z: number, radius: number, near: number, middle: number, reach: number): number
  add_part(core: number, model: number, node: number, joints: number, data: number): number
  set_visible(core: number, part: number, visible: number): void
  add_actor(core: number, animator: number, root: number, firstPart: number, parts: number, clip: number): void
  actor_rows(core: number): number
  forget_actors(core: number): void
}

const LAYOUT = 1
/** Số f32 của một vật: ma trận 16, số phụ 4, tâm 3, bán kính, ba khoảng cách đổi mức, một ô trống */
export const ITEM_FLOATS = 28
const DRAW_WORDS = 8

export interface GroundGrid {
  x: number
  z: number
  step: number
  columns: number
  rows: number
  heights: Float32Array
}

export interface SchoolInput {
  seed: number
  levels: number
  castsShadow?: boolean
  detail: number
  reach: number
  count: number
  length: number
  center: [number, number, number]
  roam: number
  spread: number
  speed: number
  align: number
  /** Thợ lặn vào trong khoảng này thì cá né, mét */
  shy?: number
}

/** Số ô của PreyRow trong rust/src/prey_row.rs */
const PREY_ROW = 20
/** Số f32 của ActorRow trong rust/src/actors.rs: chỗ đứng 3, góc xoay 4, độ phóng 3, nhịp, clip, các lưới đang hiện */
export const ACTOR_ROW = 13
export const NO_PARENT = 0xffffffff
export const PATHS = ['translation', 'rotation', 'scale'] as const
const INTERPOLATIONS = ['LINEAR', 'STEP', 'CUBICSPLINE'] as const

export interface NodeInput {
  /** Số thứ tự trong nhánh, cha đứng trước con; -1 là gốc nhánh */
  parent: number
  translation: ArrayLike<number>
  rotation: ArrayLike<number>
  scale: ArrayLike<number>
}

/** Tên theo đúng chuẩn glTF, node tính từ gốc nhánh */
export interface ChannelInput {
  node: number
  path: (typeof PATHS)[number]
  interpolation: (typeof INTERPOLATIONS)[number]
  times: ArrayLike<number>
  values: ArrayLike<number>
}

export interface ClipInput {
  duration: number
  channels: ChannelInput[]
}

export interface ModelInput {
  levels: number
  transparent?: boolean
  castsShadow?: boolean
  center: [number, number, number]
  radius: number
  near: number
  middle: number
  reach: number
}

export interface SkinInput {
  /** Mã node trong lõi */
  joints: number[]
  /** 16 số mỗi khớp */
  inverseBind: ArrayLike<number>
}

/** `Flow` của engine: depth, current và modes, mỗi sóng 8 số */
export interface FlowInput {
  depth: number
  current: [number, number]
  /** Số sóng đầu bảng thuộc loại xoáy */
  eddies: number
  modes: Float64Array
}

/** Danh sách vẽ của một khung: các mảng trỏ thẳng vào bộ nhớ của Rust, chỉ dùng trong khung đó */
export interface FrameView {
  /** 8 số mỗi lệnh: lưới (lô * 4 + mức), vật liệu, world, xương, instance đầu, số instance, cờ, trống */
  draws: Uint32Array
  /** Như draws, cho lượt vẽ bóng đổ */
  shadowDraws: Uint32Array
  instances: Float32Array
  extras: Float32Array
  /** 16 số mỗi node */
  worlds: Float32Array
  /** 16 số mỗi khớp, đã ở hệ world: shader không nhân thêm ma trận world của lưới */
  joints: Float32Array
}

export class Core {
  private wasm: Exports
  private core: number

  constructor(wasm: Exports) {
    this.wasm = wasm
    this.core = wasm.create()
  }

  static async load(bytes: BufferSource) {
    const { instance } = await WebAssembly.instantiate(bytes)
    return new Core(instance.exports as unknown as Exports)
  }

  private send(values: Float32Array) {
    const at = this.wasm.alloc(values.length)
    new Float32Array(this.wasm.memory.buffer, at, values.length).set(values)
    return at
  }

  setGround({ x, z, step, columns, rows, heights }: GroundGrid) {
    this.wasm.set_ground(this.core, x, z, step, columns, rows, this.send(heights))
  }

  /** Vật đứng yên cùng loại, ITEM_FLOATS số mỗi vật. Trả về mã lô */
  addBatch(levels: number, items: Float32Array, castsShadow = false) {
    return this.wasm.add_batch(this.core, levels, Number(castsShadow), items.length / ITEM_FLOATS, this.send(items))
  }

  /** Co ngưỡng đổi mức của một lô addBatch: 1 là như lúc nạp, nhỏ hơn thì đổi sang bản nhẹ sớm hơn */
  setDetailScale(batch: number, scale: number) {
    this.wasm.set_detail_scale(this.core, batch, scale)
  }

  /** Lưới va chạm, 9 số mỗi tam giác. Trả về mã hình */
  addSolidShape(corners: Float32Array) {
    return this.wasm.add_solid_shape(this.core, corners.length, this.send(corners))
  }

  /** Đặt các vật cùng hình, 16 số mỗi vật. group 0 luôn có mặt, nhóm khác bật tắt bằng setSolidsHere */
  addSolids(shape: number, group: number, matrices: Float64Array) {
    this.wasm.add_solids(this.core, shape, group, matrices.length / 16, this.sendDoubles(matrices))
  }

  setSolidsHere(group: number, isHere: boolean) {
    this.wasm.set_solids_here(this.core, group, Number(isHere))
  }

  /** Chỗ đứng rồi vận tốc, ghi trước khi gọi pushSolids và đọc lại sau đó */
  solidBody() {
    return new Float64Array(this.wasm.memory.buffer, this.wasm.solid_body(this.core), 6)
  }

  pushSolids(radius: number) {
    this.wasm.push_solids(this.core, radius)
  }

  gatherSolids(x: number, y: number, z: number, reach: number) {
    this.wasm.gather_solids(this.core, x, y, z, reach)
  }

  /** onlyNear: chỉ xét các vật của lần gatherSolids gần nhất */
  solidClearance(x: number, y: number, z: number, limit: number, onlyNear: boolean) {
    return this.wasm.solid_clearance(this.core, x, y, z, limit, Number(onlyNear))
  }

  /** Số tam giác từng mức: mức xa chỉ còn vài vật thì Rust vẽ luôn bằng bản nét hơn, bớt một lượt vẽ */
  setTriangles(batch: number, [a, b = 0, c = 0, d = 0]: number[]) {
    this.wasm.set_triangles(this.core, batch, a, b, c, d)
  }

  /**
   * Cho một lô addBatch đổi mức êm. margin: nới cầu bao khi lọc lượt hình, mét.
   * fades: trả về mã lô vẽ các vật đang tan, cùng số mức, số phụ thứ tư là độ tan (âm là bản cũ)
   */
  smoothBatch(batch: number, margin: number, fades: boolean) {
    return this.wasm.smooth_batch(this.core, batch, margin, Number(fades))
  }

  /** Một đàn cá. Trả về mã lô */
  addSchool({ seed, levels, castsShadow = false, detail, reach, count, length, center: [x, y, z], roam, spread, speed, align, shy = 2.5 }: SchoolInput) {
    return this.wasm.add_school(this.core, seed, levels, Number(castsShadow), detail, reach, count, length, x, y, z, roam, spread, speed, align, shy)
  }

  /** Đá cho cá tránh, 4 số mỗi tảng: tâm và bán kính */
  setRocks(rocks: Float32Array) {
    this.wasm.set_rocks(this.core, rocks.length / 4, this.send(rocks))
  }

  private sendDoubles(values: Float64Array) {
    return this.send(new Float32Array(values.buffer, values.byteOffset, values.length * 2))
  }

  /** zone và numbers: xem set_site trong rust/src/lib.rs */
  setSite(zone: number, numbers: number[]) {
    this.wasm.set_site(this.core, zone, numbers.length, this.sendDoubles(Float64Array.from(numbers)))
  }

  siteHeight(x: number, z: number) {
    return this.wasm.site_height(this.core, x, z)
  }

  siteMask(x: number, z: number) {
    return this.wasm.site_mask(this.core, x, z)
  }

  emitBubbles({ x, y, z }: Point, count: number, spread: number) {
    this.wasm.emit_bubbles(this.core, x, y, z, count, spread)
  }

  emitSand({ x, y, z }: Point, count: number, spread: number) {
    this.wasm.emit_sand(this.core, x, y, z, count, spread)
  }

  updateBubbles(dt: number, time: number) {
    return this.readParticles(this.wasm.update_bubbles(this.core, dt, time))
  }

  updateSand(dt: number) {
    return this.readParticles(this.wasm.update_sand(this.core, dt))
  }

  /** Mỗi hạt còn sống bốn số ở mỗi mảng, chỉ dùng trong khung này */
  private readParticles(at: number) {
    const { buffer } = this.wasm.memory
    const [place, look, live] = new Uint32Array(buffer, at, 3)
    return { place: new Float32Array(buffer, place, live * 4), look: new Float32Array(buffer, look, live * 4) }
  }

  setFlow({ depth, current: [x, z], eddies, modes }: FlowInput) {
    this.wasm.set_flow(this.core, depth, x, z, eddies, modes.length / 8, this.sendDoubles(modes))
  }

  /** Ô nhớ để đặt một con vật trước khi gọi các luật prey. Lấy lại mỗi lần vì bộ nhớ Rust có thể nở ra */
  preyRow() {
    return new Float64Array(this.wasm.memory.buffer, this.wasm.prey_row(this.core), PREY_ROW)
  }

  /** Bộ số của một loài, trả về mã loài */
  addPreyKind(numbers: number[]) {
    return this.wasm.add_prey_kind(this.core, this.sendDoubles(Float64Array.from(numbers)))
  }

  updatePrey(kind: number, dt: number) {
    return this.wasm.prey_update(this.core, kind, dt) === 1
  }

  pokePrey(kind: number) {
    this.wasm.prey_poke(this.core, kind)
  }

  scarePrey(kind: number) {
    this.wasm.prey_scare(this.core, kind)
  }

  grabPrey(kind: number) {
    return this.wasm.prey_grab(this.core, kind)
  }

  addMover(kind: number, motion: number, walkSpeed: number) {
    return this.wasm.add_mover(this.core, kind, motion, walkSpeed)
  }

  updateMover(mover: number, dt: number) {
    this.wasm.mover_update(this.core, mover, dt)
  }

  /** Thêm cả nhánh vật thể. Trả về mã node đầu, các node sau đánh số liền theo */
  addNodes(nodes: NodeInput[], parent = NO_PARENT) {
    const values = nodes.flatMap((node) => [node.parent, ...Array.from(node.translation), ...Array.from(node.rotation), ...Array.from(node.scale)])
    return this.wasm.add_nodes(this.core, parent, nodes.length, this.send(Float32Array.from(values)))
  }

  setNode(node: number, path: (typeof PATHS)[number], [x, y, z, w = 0]: number[]) {
    this.wasm.set_node(this.core, node, PATHS.indexOf(path), x, y, z, w)
  }

  /** Bộ clip của một loài */
  addRig(clips: ClipInput[]) {
    const channelValues = ({ node, path, interpolation, times, values }: ChannelInput) =>
      [node, PATHS.indexOf(path), INTERPOLATIONS.indexOf(interpolation), times.length, ...Array.from(times), ...Array.from(values)]
    const values = Float32Array.from(clips.flatMap(({ duration, channels }) => [duration, channels.length, ...channels.flatMap(channelValues)]))
    return this.wasm.add_rig(this.core, values.length, this.send(values))
  }

  /** Cho nhánh có gốc là root chuyển động theo bộ clip */
  addAnimator(rig: number, root: number) {
    return this.wasm.add_animator(this.core, rig, root)
  }

  /** Hòa từ tư thế đang thấy trong fade giây; speed âm là phát ngược */
  play(animator: number, clip: number, { fade = 0.2, loop = true, speed = 1 } = {}) {
    this.wasm.play(this.core, animator, clip, fade, Number(loop), speed)
  }

  /** Như mixer.timeScale: đổi nhịp cả clip đang phát lẫn clip đang tắt dần, gọi mỗi khung được */
  setSpeed(animator: number, speed: number) {
    this.wasm.set_speed(this.core, animator, speed)
  }

  /** Đặt giờ của clip đang phát, giây */
  setTime(animator: number, time: number) {
    this.wasm.set_time(this.core, animator, time)
  }

  stop(animator: number, fade = 0.2) {
    this.wasm.stop(this.core, animator, fade)
  }

  setAwake(animator: number, awake: boolean) {
    this.wasm.set_awake(this.core, animator, Number(awake))
  }

  ended(animator: number) {
    return this.wasm.ended(this.core, animator) === 1
  }

  /** Một lưới cùng vật liệu. Trả về mã lô, chung dãy số với addBatch và addSchool */
  addModel({ levels, transparent = false, castsShadow = false, center: [x, y, z], radius, near, middle, reach }: ModelInput) {
    return this.wasm.add_model(this.core, levels, Number(transparent), Number(castsShadow), x, y, z, radius, near, middle, reach)
  }

  /** Đặt một lưới vào node. Trả về mã vật, dùng cho setVisible */
  addPart(model: number, node: number, { joints, inverseBind }: SkinInput = { joints: [], inverseBind: [] }) {
    const matrices = Array.from(inverseBind)
    const values = joints.flatMap((joint, i) => [joint, ...matrices.slice(i * 16, i * 16 + 16)])
    return this.wasm.add_part(this.core, model, node, joints.length, this.send(Float32Array.from(values)))
  }

  setVisible(part: number, visible: boolean) {
    this.wasm.set_visible(this.core, part, Number(visible))
  }

  /** Giao con vật cho actorRows: gốc nhánh, lưới đầu và số lưới, clip đang phát */
  addActor(animator: number, root: number, firstPart: number, parts: number, clip: number) {
    this.wasm.add_actor(this.core, animator, root, firstPart, parts, clip)
  }

  /** ACTOR_ROW số mỗi con theo thứ tự addActor, ghi trước khi gọi frame. Lấy lại mỗi khung vì bộ nhớ có thể nở ra */
  actorRows(count: number) {
    return new Float32Array(this.wasm.memory.buffer, this.wasm.actor_rows(this.core), count * ACTOR_ROW)
  }

  /** Bỏ mọi node, lưới addModel và con vật. Bộ clip addRig còn nguyên */
  forgetActors() {
    this.wasm.forget_actors(this.core)
  }

  /** Ma trận nhìn từ mặt trời và nửa bề rộng vùng bóng, mét. Chưa gọi thì không có lượt bóng */
  setShadow(matrix: ArrayLike<number>, halfWidth: number) {
    const at = this.wasm.input(this.core)
    new Float32Array(this.wasm.memory.buffer, at + 108, 17).set([halfWidth, ...Array.from(matrix)])
  }

  /** viewProjection: 16 số xếp theo cột. margin: nới cầu bao khi lọc, mét */
  frame(time: number, dt: number, eye: ArrayLike<number>, viewProjection: ArrayLike<number>, margin: number): FrameView {
    return this.read(this.run(time, dt, eye, viewProjection, margin))
  }

  /** Như frame nhưng chỉ trả địa chỉ vùng FRAME, cho bên tự đọc bộ nhớ */
  run(time: number, dt: number, eye: ArrayLike<number>, viewProjection: ArrayLike<number>, margin: number) {
    const at = this.wasm.input(this.core)
    new Float64Array(this.wasm.memory.buffer, at, 5).set([time, dt, eye[0], eye[1], eye[2]])
    const view = new Float32Array(this.wasm.memory.buffer, at + 40, 17)
    view.set(viewProjection)
    view[16] = margin
    return this.wasm.frame(this.core)
  }

  get memory() {
    return this.wasm.memory
  }

  private read(at: number): FrameView {
    const { buffer } = this.wasm.memory
    const cells = new Uint32Array(buffer, at, 16)
    if (cells[14] !== LAYOUT) throw new Error(`Lõi Rust dùng bố cục ${cells[14]}, trang này đọc bố cục ${LAYOUT}`)
    return {
      draws: new Uint32Array(buffer, cells[0], cells[1] * DRAW_WORDS),
      shadowDraws: new Uint32Array(buffer, cells[2], cells[3] * DRAW_WORDS),
      instances: new Float32Array(buffer, cells[8], cells[9] * 16),
      extras: new Float32Array(buffer, cells[15], cells[9] * 4),
      worlds: new Float32Array(buffer, cells[4], cells[5] * 16),
      joints: new Float32Array(buffer, cells[6], cells[7] * 16),
    }
  }
}
