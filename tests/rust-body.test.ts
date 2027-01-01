import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import './viteImports.ts'
import { Core } from '../src/rust/core.ts'
import { seeded } from '../src/world/noise.ts'

const { Player } = await import('../src/engine/player.ts')
const { createRustSite } = await import('../src/rust/site.ts')
const { Bubbles, SandPuff } = await import('../src/world/particles.ts')
const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))

test('va chạm đá, đáy, mặt nước: Rust đẩy người chơi về đúng chỗ bản JavaScript đẩy', async () => {
  const core = await Core.load(wasm)
  const site = createRustSite(core, 'zone_reef')
  const random = seeded(4)
  const rocks = Array.from({ length: 200 }, () => {
    const [x, z] = [random() * 40 - 20, random() * 40]
    return { center: new THREE.Vector3(x, site.height(x, z), z), radius: 0.3 + random() * 1.2 }
  })
  core.setRocks(Float32Array.from(rocks.flatMap(({ center, radius }) => [...center, radius])))
  const player = new Player()
  let moved = 0
  for (let i = 0; i < 5000; i++) {
    const waterTop = random() * 0.4 - 0.2
    player.position.set(random() * 40 - 20, random() * -10 + 0.5, random() * 40)
    player.velocity.set(random() - 0.5, random() - 0.5, random() - 0.5)
    const before = player.position.clone()
    core.body().set([...player.position, ...player.velocity])
    core.collide(waterTop)
    player.collide(site.height, rocks, waterTop)
    const expected = [...player.position, ...player.velocity]
    core.body().forEach((value, k) => assert.ok(Math.abs(value - expected[k]) < 1e-5, `lần ${i}, số ${k}: ${value} và ${expected[k]}`))
    if (!before.equals(player.position)) moved++
  }
  assert.ok(moved > 500 && moved < 4500, `${moved} lần bị đẩy`)
})

// Hạt giống phải khớp BUBBLE_SEED và SAND_SEED trong rust/src/lib.rs
for (const [name, Particles, seed] of [['bong bóng', Bubbles, 21], ['bụi cát', SandPuff, 22]] as const) {
  test(`${name}: Rust vẽ đúng các hạt bản JavaScript vẽ`, async () => {
    const core = await Core.load(wasm)
    const js = new Particles()
    const rust = new Particles()
    rust.source = name === 'bong bóng'
      ? { emit: core.emitBubbles.bind(core), update: core.updateBubbles.bind(core) }
      : { emit: core.emitSand.bind(core), update: core.updateSand.bind(core) }
    const original = Math.random
    Math.random = seeded(seed)
    const liveOf = ({ mesh }: typeof js) => {
      const geometry = mesh.geometry as THREE.InstancedBufferGeometry
      return ['aPlace', 'aLook'].flatMap((key) => [...geometry.attributes[key].array.slice(0, geometry.instanceCount * 4)])
    }
    let most = 0
    for (let frame = 0; frame < 1200; frame++) {
      if (frame % 70 === 0) [js, rust].forEach((one) => one.emit(new THREE.Vector3(frame / 100, -6, 3), 12, 0.4))
      ;[js, rust].forEach((one) => one.update(1 / 60, frame / 60))
      const expected = liveOf(js)
      const actual = liveOf(rust)
      assert.equal(actual.length, expected.length, `khung ${frame}`)
      actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-5, `khung ${frame}, số ${i}`))
      most = Math.max(most, expected.length)
    }
    Math.random = original
    assert.ok(most > 0)
  })
}
