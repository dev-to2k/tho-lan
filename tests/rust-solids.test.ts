import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { Solids, type SolidSource } from '../src/engine/solids.ts'
import { Core } from '../src/rust/core.ts'
import { RustSolids } from '../src/rust/solids.ts'
import { seeded } from '../src/world/noise.ts'

const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))

/** Đống đá, tấm hở, vật lật gương và méo nằm chồng lên nhau */
function scene(random: () => number): SolidSource[] {
  const shapes = [new THREE.IcosahedronGeometry(1, 3), new THREE.BoxGeometry(2, 0.2, 2), new THREE.PlaneGeometry(2, 2, 6, 6), new THREE.TorusKnotGeometry(0.7, 0.2, 60, 8)]
  return shapes.map((geometry) => ({
    geometry,
    matrices: Array.from({ length: 12 }, (_, i) => {
      const spot = new THREE.Vector3(random() * 8 - 4, random() * 3, random() * 8 - 4)
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * 6, random() * 6, random() * 6))
      const size = new THREE.Vector3(0.4 + random(), 0.4 + random(), (0.4 + random()) * (i % 4 === 0 ? -1 : 1))
      return new THREE.Matrix4().compose(spot, turn, size)
    }),
  }))
}

test('va chạm bản Rust trùng bản JavaScript: đẩy, trượt, đo khoảng thoáng, vật có lúc vắng mặt', async () => {
  const random = seeded(5)
  const sources = scene(random)
  let isHere = true
  const [plain, rust] = [new Solids(), new RustSolids(await Core.load(wasm))]
  for (const solids of [plain, rust]) {
    solids.add(sources.slice(0, 2))
    solids.add(sources.slice(2), () => isHere)
  }
  let touched = 0
  for (let i = 0; i < 4000; i++) {
    isHere = i % 3 > 0
    const start = new THREE.Vector3(random() * 10 - 5, random() * 4 - 0.5, random() * 10 - 5)
    const speed = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
    const [a, b] = [plain, rust].map((solids) => {
      const [position, velocity] = [start.clone(), speed.clone()]
      const gaps = [solids.clearance(start, 0.6), solids.around(start, 2).clearance(start, 0.6)]
      solids.push(position, 0.3, velocity)
      return [...position.toArray(), ...velocity.toArray(), ...gaps]
    })
    if (a[0] !== start.x) touched++
    a.forEach((value, k) => assert.ok(Math.abs(value - b[k]) < 1e-6, `lần ${i}, số ${k}: ${value} và ${b[k]}`))
  }
  assert.ok(touched > 500, `chạm ${touched} lần`)
})
