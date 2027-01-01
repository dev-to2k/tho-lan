// Lớp nối với rust/physics: lực lên thân thợ lặn. Một lần gọi mỗi khung hình.

interface Exports {
  memory: WebAssembly.Memory
  body_create(): number
  body_step(body: number): void
}

/** Ý nghĩa và đơn vị từng số: rust/physics/src/lib.rs */
export interface BodySpec {
  mass: number
  gas: number
  neutralDepth: number
  dragArea: number
  buoyancyFelt: number
  pushBoost: number
  currentFelt: number
  settle: number
}

interface Vector {
  x: number
  y: number
  z: number
}

export interface Surroundings {
  current: Vector
  /** Mét dưới mặt nước */
  depth: number
  /** Sức nặng dưới nước của túi hàng, Newton */
  load: number
}

const VELOCITY = 8
const CELLS = 20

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
    this.cells.set([spec.mass, spec.gas, spec.neutralDepth, spec.dragArea, spec.buoyancyFelt, spec.pushBoost, spec.currentFelt, spec.settle])
  }

  /** Cập nhật velocity tại chỗ. wish: hướng muốn bơi nhân tốc độ bơi đều */
  step(velocity: Vector, wish: Vector, { current, depth, load }: Surroundings, dt: number) {
    this.cells.set([velocity.x, velocity.y, velocity.z, wish.x, wish.y, wish.z, current.x, current.y, current.z, depth, load, dt], VELOCITY)
    this.wasm.body_step(this.body)
    const cells = this.cells
    velocity.x = cells[VELOCITY]
    velocity.y = cells[VELOCITY + 1]
    velocity.z = cells[VELOCITY + 2]
  }
}
