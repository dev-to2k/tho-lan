import type { Mesh, WebGLRenderer } from 'three'

export interface FrameBatch {
  /** mã lô Rust trả về */
  batch: number
  /** các lưới của game theo mức chi tiết */
  levels: Mesh[][]
  /** attribute nhận số phụ của từng instance */
  extra?: string
  shadow?: 'view' | 'list'
  shadowOnly?: boolean
}

export interface FrameEye {
  world: ArrayLike<number>
  viewProjection: ArrayLike<number>
}

/** engine: null khi khung này không vẽ bóng */
export interface FrameCore {
  memory: WebAssembly.Memory
  step(engine: { shadow: { matrix: ArrayLike<number> } } | null, eye: FrameEye, time: number, dt: number): number
}

export interface CompatFrame {
  view: { f32: Float32Array; start(cell: number): number }
  tick(time: number, dt: number): void
  collect(): void
  detach(): void
}

export function attachFrame(renderer: WebGLRenderer, core: FrameCore, batches: FrameBatch[]): CompatFrame
