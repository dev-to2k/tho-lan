// Lớp nối với rust/physics: lực lên thân thợ lặn. Một lần gọi mỗi khung hình.

interface Exports {
  memory: WebAssembly.Memory
  body_create(): number
  body_advance(body: number): void
}

/** Ý nghĩa và đơn vị từng số: rust/physics/src/lib.rs */
export interface BodySpec {
  mass: number
  gas: number
  deadWeight: number
  dragSwim: number
  dragRest: number
  jacketLag: number
  buoyancyShare: number
  startPush: number
  currentShare: number
  hold: number
}

interface Vector {
  x: number
  y: number
  z: number
}

// Thứ tự ô theo struct Body, mỗi ô một số f64
const WISH = 10
const DEPTH = 16
const VELOCITY = 18
const MOVED = 21
const CELLS = 24

export class BodyPhysics {
  private wasm: Exports
  private body: number

  constructor(wasm: Exports) {
    this.wasm = wasm
    this.body = wasm.body_create()
  }

  static async load(bytes: BufferSource) {
    const { instance } = await WebAssembly.instantiate(bytes)
    return new BodyPhysics(instance.exports as unknown as Exports)
  }

  private get cells() {
    return new Float64Array(this.wasm.memory.buffer, this.body, CELLS)
  }

  setSpec(spec: BodySpec) {
    const { mass, gas, deadWeight, dragSwim, dragRest, jacketLag, buoyancyShare, startPush, currentShare, hold } = spec
    this.cells.set([mass, gas, deadWeight, dragSwim, dragRest, jacketLag, buoyancyShare, startPush, currentShare, hold])
  }

  /** Cập nhật vị trí và vận tốc tại chỗ. wish: hướng muốn bơi nhân tốc độ bơi đều. Mặt nước ở y = 0 */
  swim(position: Vector, velocity: Vector, wish: Vector, dt: number) {
    const cells = this.cells
    cells.set([wish.x, wish.y, wish.z], WISH)
    cells.set([-position.y, dt, velocity.x, velocity.y, velocity.z], DEPTH)
    this.wasm.body_advance(this.body)
    velocity.x = cells[VELOCITY]
    velocity.y = cells[VELOCITY + 1]
    velocity.z = cells[VELOCITY + 2]
    position.x += cells[MOVED]
    position.y += cells[MOVED + 1]
    position.z += cells[MOVED + 2]
  }
}
