import type { Obstacle } from '../engine/player'
import type { School } from '../world/fish'
import type { Cell } from '../world/scatter'
import type { Site } from '../world/terrain'

/** Link artifact không truyền tham số nên dùng #rust; trên web riêng dùng ?engine=rust */
const wanted = location.hash === '#rust' || new URLSearchParams(location.search).get('engine') === 'rust'

/** null: dùng bản JavaScript. Máy không chạy được WebAssembly SIMD thì cũng quay về bản JavaScript */
export async function startRust(cells: Cell[], schools: School[], site: Site, obstacles: Obstacle[]) {
  if (!wanted) return null
  try {
    const { driveWithRust } = await import('./drive')
    return await driveWithRust(cells, schools, site, obstacles)
  } catch (error) {
    console.warn('Không bật được lõi Rust, dùng bản JavaScript', error)
    return null
  }
}
