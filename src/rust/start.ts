import type { Obstacle } from '../engine/player'
import type { ZoneId } from '../game/types'
import type { School } from '../world/fish'
import type { Cell } from '../world/scatter'
import type { RustCore, Stage } from './drive'

/** Link artifact không truyền tham số nên dùng #rust; trên web riêng dùng ?engine=rust */
const wanted = location.hash === '#rust' || new URLSearchParams(location.search).get('engine') === 'rust'

/** null: dùng bản JavaScript. Máy không chạy được WebAssembly SIMD thì cũng quay về bản JavaScript */
async function orJavaScript<T>(run: () => Promise<T>) {
  try {
    return await run()
  } catch (error) {
    console.warn('Không bật được lõi Rust, dùng bản JavaScript', error)
    return null
  }
}

/** Nạp lõi trước khi dựng cảnh, vì cảnh hỏi hình đáy biển rất nhiều lần */
export async function openRust(zone: ZoneId) {
  return wanted ? orJavaScript(async () => (await import('./drive')).openCore(zone)) : null
}

export async function startRust(rust: RustCore | null, cellLists: Cell[][], schools: School[], obstacles: Obstacle[], stage: Stage) {
  return rust && orJavaScript(async () => (await import('./drive')).driveWithRust(rust, cellLists, schools, obstacles, stage))
}
