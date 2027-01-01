import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import './viteImports.ts'
import { SPECIES } from '../src/game/balance.ts'
import { Core } from '../src/rust/core.ts'
import type { Motion, MotionWorld } from '../src/world/motion.ts'
import { seeded } from '../src/world/noise.ts'
import { createPrey, preyRules, type Prey } from '../src/world/prey.ts'

const { CrabMotion, KingCrabMotion, LobsterMotion, StillMotion } = await import('../src/world/motion.ts')
const { createRustMotion } = await import('../src/rust/motion.ts')
const { createRustSite } = await import('../src/rust/site.ts')
const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))
const DT = 1 / 30
const SAND_LIMIT = 0.35

const MOTIONS: Record<keyof typeof SPECIES, () => Motion> = {
  top_shell: () => new StillMotion(),
  green_lobster: () => new LobsterMotion(0.07),
  ornate_lobster: () => new LobsterMotion(0.8, 1), // nằm ngoài hang, chỉ có một mét trống
  king_crab: () => new KingCrabMotion(),
  blue_crab: () => new CrabMotion(true),
}

const numbersOf = ({ position, home, yaw }: Prey) => [position.x, position.y, position.z, home.x, home.y, home.z, yaw]

for (const [name, params] of Object.entries(SPECIES)) {
  test(`${name}: cử động Rust trùng bản JavaScript trong 20 phút bị quấy trên rạn`, async () => {
    const core = await Core.load(wasm)
    const site = createRustSite(core, 'zone_reef')
    const random = seeded(8)
    // mép dải đá: có hướng chạy được, có hướng bị chặn
    const [js, rust] = [0, 1].map(() => createPrey(params, { x: -10, y: -6, z: 33 }, 0.7))
    const original = MOTIONS[name as keyof typeof SPECIES]()
    const copy = createRustMotion(core, original)
    const world: MotionWorld = { hunter: { x: 0, y: 0, z: 0 }, isSand: (x, z) => site.mask(x, z) < SAND_LIMIT }
    const clips = new Set<string>()
    let speed = 0
    for (let frame = 0; frame < 36000; frame++) {
      if (frame % 90 === 0) {
        world.hunter = { x: js.position.x + random() * 8 - 4, y: js.position.y + random(), z: js.position.z + random() * 8 - 4 }
        speed = random() < 0.6 ? 0 : random() * 2.5
      }
      const act = random()
      for (const prey of [js, rust]) {
        preyRules.update(prey, { position: world.hunter, speed, lampOnPrey: false }, DT)
        if (act < 0.01) preyRules.poke(prey)
        if (frame % 9000 === 8900) prey.state = 'grabbed'
        if (frame % 9000 === 8950) preyRules.scare(prey)
      }
      const expected = original.update(js, world, DT)
      const actual = copy.update(rust, world, DT)
      const at = `khung ${frame}, ${js.state}`
      assert.deepEqual([actual.clip, actual.mirror, actual.kicksSand], [expected.clip, expected.mirror, expected.kicksSand], at)
      assert.ok(Math.abs(actual.timeScale - expected.timeScale) < 1e-9, at)
      assert.ok(Math.abs(actual.yaw - expected.yaw) < 1e-9, at)
      numbersOf(rust).forEach((value, i) => assert.ok(Math.abs(value - numbersOf(js)[i]) < 1e-9, `${at}, số ${i}`))
      clips.add(expected.clip)
    }
    assert.ok(name === 'top_shell' || (clips.has('flee') && clips.has('grabbed')), [...clips].join(' '))
  })
}
