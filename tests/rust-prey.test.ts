import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SPECIES } from '../src/game/balance.ts'
import { Core } from '../src/rust/core.ts'
import { createRustPreyRules } from '../src/rust/prey.ts'
import { seeded } from '../src/world/noise.ts'
import { createPrey, preyRules, type Point } from '../src/world/prey.ts'

const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))
const DT = 1 / 30
const HOME = { x: 3, y: -6, z: -2 }

test('mọi loài: luật Rust cho cùng kết quả với bản JavaScript khi người chơi làm đủ trò trong 20 phút', async () => {
  const rules = createRustPreyRules(await Core.load(wasm))
  for (const [name, params] of Object.entries(SPECIES)) {
    const random = seeded(5)
    const [js, rust] = [0, 1].map(() => createPrey(params, { ...HOME }, 0.7))
    const seen = new Set<string>()
    let hunter: Point = { x: 3, y: -5.5, z: 2 }
    let speed = 0
    let lampOnPrey = false
    for (let frame = 0; frame < 36000; frame++) {
      if (frame % 45 === 0) {
        hunter = { x: HOME.x + random() * 8 - 4, y: HOME.y + random() * 1.5, z: HOME.z + random() * 8 - 4 }
        speed = random() < 0.5 ? 0.1 : random() * 2.5
        lampOnPrey = random() < 0.3
      }
      assert.equal(rules.update(rust, { position: hunter, speed, lampOnPrey }, DT), preyRules.update(js, { position: hunter, speed, lampOnPrey }, DT))
      const grab = preyRules.grab(js, hunter)
      assert.equal(rules.grab(rust, hunter), grab, `${name}, khung ${frame}`)
      const act = random()
      if (act < 0.03) {
        rules.poke(rust)
        preyRules.poke(js)
      }
      if (act > 0.999) {
        rules.scare(rust)
        preyRules.scare(js)
      }
      assert.equal(rust.state, js.state, `${name}, khung ${frame}`)
      assert.equal(rust.pokes, js.pokes)
      for (const key of ['timer', 'alert'] as const) assert.ok(Math.abs(rust[key] - js[key]) < 1e-9, `${name}, khung ${frame}, ${key}`)
      for (const axis of ['x', 'y', 'z'] as const) assert.ok(Math.abs(rust.position[axis] - js.position[axis]) < 1e-9)
      seen.add(js.state)
    }
    assert.ok(seen.has('flee') && seen.has('hidden'), name)
    if (params.catchType === 'lure') assert.ok(seen.has('lured') && seen.has('retreat'), name)
  }
})
