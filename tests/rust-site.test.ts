import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { Core } from '../src/rust/core.ts'
import { seeded } from '../src/world/noise.ts'

// Mã của game viết cho Vite: import không đuôi, đọc thẳng .json, và hỏi trình duyệt ngay lúc nạp
registerHooks({
  resolve(path, context, next) {
    try {
      return next(path, context)
    } catch (error) {
      if (!path.startsWith('.')) throw error
      return next(`${path}.ts`, context)
    }
  },
  load: (url, context, next) => next(url, url.endsWith('.json') ? { ...context, importAttributes: { type: 'json' } } : context),
})
Object.assign(globalThis, { window: globalThis, matchMedia: () => ({ matches: false }), location: { hash: '', search: '' } })

const { createSite } = await import('../src/world/terrain.ts')
const { createRustSite } = await import('../src/rust/site.ts')
const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))

for (const zone of ['zone_reef', 'zone_fjord', 'zone_wall'] as const) {
  test(`${zone}: đáy biển Rust trùng đáy biển JavaScript ở 20.000 điểm`, async () => {
    const js = createSite(zone)
    const rust = createRustSite(await Core.load(wasm), zone)
    const random = seeded(3)
    for (let i = 0; i < 20000; i++) {
      const x = random() * 180 - 90
      const z = random() * 180 - 90
      assert.ok(Math.abs(js.height(x, z) - rust.height(x, z)) < 1e-9, `độ cao ở ${x}, ${z}: ${js.height(x, z)} và ${rust.height(x, z)}`)
      assert.ok(Math.abs(js.mask(x, z) - rust.mask(x, z)) < 1e-9, `dải đá ở ${x}, ${z}`)
    }
  })
}
