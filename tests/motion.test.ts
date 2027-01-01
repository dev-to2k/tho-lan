import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CrabMotion, flipProgress, LobsterMotion, type MotionWorld } from '../src/world/motion.ts'
import { createPrey, grabPrey, scare, updatePrey, type Prey } from '../src/world/prey.ts'

const CRAB = {
  catchType: 'back_grab', holdTime: 0.4, senseRadius: 4, alertRate: 1, alertDecay: 0.2,
  fleeSpeed: 2.8, fleeDurationSec: 1.8, hideTimeSec: 12, backAngleDeg: 110,
}
const LOBSTER = {
  catchType: 'lure', holdTime: 0.5, senseRadius: 5, alertRate: 1, fleeSpeed: 4, fleeDurationSec: 1.2,
  hideTimeSec: 15, lurePokes: 2, luredCrawlM: 0.8, luredCrawlSec: 1, luredOutSec: 4,
}
const openSand: MotionWorld = { hunter: { x: 0, y: -4, z: 2 }, isSand: () => true }
const far = { position: { x: 0, y: 0, z: 90 }, speed: 0, lampOnPrey: false }
const DT = 1 / 30

const crab = () => createPrey({ ...CRAB }, { x: 0, y: -5, z: 0 }, 0)

function run(prey: Prey, motion: CrabMotion | LobsterMotion, seconds: number, world = openSand) {
  let pose = motion.update(prey, world, 0)
  for (let t = 0; t < seconds; t += DT) {
    updatePrey(prey, far, DT)
    pose = motion.update(prey, world, DT)
  }
  return pose
}

test('ghẹ vùi cát, bị chú ý thì ngóc lên, nghi nhiều thì giơ càng', () => {
  const prey = crab()
  const motion = new CrabMotion(true)
  assert.equal(motion.update(prey, openSand, DT).clip, 'buried')
  prey.alert = 0.3
  assert.equal(motion.update(prey, openSand, DT).clip, 'idle')
  prey.alert = 0.6
  assert.equal(motion.update(prey, openSand, DT).clip, 'threat')
})

test('ghẹ chạy khoảng 5 m ra xa người chơi rồi vùi lại ở chỗ mới', () => {
  const prey = crab()
  const motion = new CrabMotion(false)
  scare(prey)
  const pose = run(prey, motion, 2)
  assert.equal(prey.state, 'hidden')
  assert.equal(pose.clip, 'buried')
  assert.ok(pose.kicksSand)
  assert.ok(Math.abs(Math.hypot(prey.position.x, prey.position.z) - 5.04) < 0.05)
  assert.ok(prey.position.z < -4.9)
  const landed = { ...prey.position }
  run(prey, motion, 12)
  assert.equal(prey.state, 'idle')
  assert.deepEqual(prey.position, landed)
})

test('ghẹ không chui vào đá', () => {
  const prey = crab()
  const motion = new CrabMotion(false)
  const world = { ...openSand, isSand: (x: number, z: number) => z > -1 && Math.abs(x) < 8 }
  scare(prey)
  run(prey, motion, 2, world)
  assert.ok(world.isSand(prey.position.x, prey.position.z))
  assert.ok(Math.hypot(prey.position.x, prey.position.z) > 2)
})

test('ghẹ bị vây kín thì vùi tại chỗ', () => {
  const prey = crab()
  const motion = new CrabMotion(false)
  scare(prey)
  run(prey, motion, 2, { ...openSand, isSand: () => false })
  assert.ok(Math.hypot(prey.position.x, prey.position.z) < 0.01)
})

test('ghẹ lướt bằng hông: hướng chạy vuông góc với mặt', () => {
  const prey = createPrey({ ...CRAB }, { x: 0, y: -5, z: 0 }, Math.PI / 2)
  const motion = new CrabMotion(false)
  scare(prey)
  const pose = run(prey, motion, 1)
  const side = pose.mirror ? -1 : 1
  const along = prey.position.x * Math.cos(pose.yaw) * side - prey.position.z * Math.sin(pose.yaw) * side
  assert.ok(along > 0.95 * Math.hypot(prey.position.x, prey.position.z))
})

test('bắt ghẹ từ sau được, trước mặt bị kẹp', () => {
  assert.equal(grabPrey(crab(), { x: 0, y: -5, z: -1 }), 'ok')
  assert.equal(grabPrey(crab(), { x: 0, y: -5, z: 1 }), 'pinched')
})

test('búng đuôi luôn tiến, hết giờ thì đủ quãng', () => {
  let last = 0
  for (let t = 0; t <= 1.2; t += 0.01) {
    const now = flipProgress(t, 1.2)
    assert.ok(now >= last - 1e-9)
    last = now
  }
  assert.ok(Math.abs(flipProgress(1.2, 1.2) - 1) < 1e-9)
})

test('tôm bò ra bằng walk, lùi vào bằng walk ngược, chạy thì lùi', () => {
  const prey = createPrey({ ...LOBSTER }, { x: 0, y: -12, z: 0 }, 0)
  const motion = new LobsterMotion(0.4)
  prey.state = 'lured'
  assert.equal(run(prey, motion, 0.5).timeScale, 2)
  assert.equal(run(prey, motion, 1).clip, 'idle')
  assert.ok(run(prey, motion, 3.8).timeScale < 0)
  const startled = createPrey({ ...LOBSTER }, { x: 0, y: -12, z: 0 }, 0)
  scare(startled)
  assert.equal(run(startled, motion, 1).clip, 'flee')
  assert.ok(startled.position.z < -1)
})
