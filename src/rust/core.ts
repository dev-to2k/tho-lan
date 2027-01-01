// Lớp nối với lõi Rust (rust/src). Nạp cảnh một lần, rồi mỗi khung hình đúng một lần gọi frame().
// Bố cục hai vùng nhớ: rust/src/frame.rs

interface Exports {
  memory: WebAssembly.Memory
  create(): number
  alloc(floats: number): number
  input(core: number): number
  frame(core: number): number
  set_ground(core: number, x: number, z: number, step: number, columns: number, rows: number, data: number): void
  add_batch(core: number, levels: number, castsShadow: number, count: number, data: number): number
  add_school(core: number, seed: number, levels: number, castsShadow: number, detail: number, reach: number, count: number, length: number, x: number, y: number, z: number, roam: number, spread: number, speed: number, align: number): number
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
}

/** Danh sách vẽ của một khung: các mảng trỏ thẳng vào bộ nhớ của Rust, chỉ dùng trong khung đó */
export interface FrameView {
  /** 8 số mỗi lệnh: lưới (lô * 4 + mức), vật liệu, world, xương, instance đầu, số instance, cờ, trống */
  draws: Uint32Array
  /** Như draws, cho lượt vẽ bóng đổ */
  shadowDraws: Uint32Array
  instances: Float32Array
  extras: Float32Array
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

  /** Một đàn cá. Trả về mã lô */
  addSchool({ seed, levels, castsShadow = false, detail, reach, count, length, center: [x, y, z], roam, spread, speed, align }: SchoolInput) {
    return this.wasm.add_school(this.core, seed, levels, Number(castsShadow), detail, reach, count, length, x, y, z, roam, spread, speed, align)
  }

  /** Ma trận nhìn từ mặt trời và nửa bề rộng vùng bóng, mét. Chưa gọi thì không có lượt bóng */
  setShadow(matrix: ArrayLike<number>, halfWidth: number) {
    const at = this.wasm.input(this.core)
    new Float32Array(this.wasm.memory.buffer, at + 108, 17).set([halfWidth, ...Array.from(matrix)])
  }

  /** viewProjection: 16 số xếp theo cột. margin: nới cầu bao khi lọc, mét */
  frame(time: number, dt: number, eye: ArrayLike<number>, viewProjection: ArrayLike<number>, margin: number): FrameView {
    const at = this.wasm.input(this.core)
    new Float64Array(this.wasm.memory.buffer, at, 5).set([time, dt, eye[0], eye[1], eye[2]])
    const view = new Float32Array(this.wasm.memory.buffer, at + 40, 17)
    view.set(viewProjection)
    view[16] = margin
    return this.read(this.wasm.frame(this.core))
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
    }
  }
}
