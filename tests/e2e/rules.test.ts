// Luật bắt, hết hơi, túi đầy và cua trong game thật. Vị trí đặt sẵn bằng __qa, thao tác qua phím thật.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { demoStats, DIVE, FJORD, pinchLoss, REEF, SPECIES } from '../../src/game/balance.ts'
import type { UpgradeId } from '../../src/game/types.ts'
import { closeAll, openGame, step, type ProfileName, type Session } from './browser.ts'
import { createDiver, enterSea, press, type Diver, type Vec } from './diver.ts'

const OPEN_WATER = { x: 0.8, y: -2, z: 12 }
const DEN_MOUTH = { ahead: 1.1, above: 0.6 }
const OVER_BACK = { ahead: 0.2, above: 0.9 }
/** kính, túi lưới 4 kg và que được tặng kèm */
const KIT: UpgradeId[] = ['mask_old', 'bag_net', 'tool_lure']

let session: Session
let diver: Diver

async function open(profile: ProfileName) {
  session = await openGame(profile)
  diver = await createDiver(session)
  await enterSea(session, 'Bắt đầu')
}

before(() => open('desktop'))
after(closeAll)

const near = (actual: number, expected: number, slack: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${what}: ${actual.toFixed(2)}, đúng ra ${expected}`)
const isSpecies = (species: string) => (creature: any) => creature.species === species
const find = async (species: string) => (await diver.read()).creatures.find(isSpecies(species))
const again = async (index: number) => (await diver.read()).creatures[index]
const itemsOf = (species: string, weightKg: number, count: number) =>
  Array.from({ length: count }, (_, id) => ({ id, species, weightKg, damaged: false }))
const bagKg = (bag: any[]) => bag.reduce((sum, item) => sum + item.weightKg, 0)
const isVisible = (index: number) => session.page.evaluate((i: number) => (window as any).__qa.game.world.creatures[i].visible, index)

/** Chờ con vật được rải lại xong, đứng yên 0,3 giây. */
function waitForRespawn() {
  return session.page.waitForFunction(() => {
    const w = window as any
    const { creatures } = w.__qa.game.world
    if (w.__creatures === creatures) return performance.now() - w.__since > 300
    w.__creatures = creatures
    w.__since = performance.now()
    return false
  })
}

interface Preset {
  bag?: object[]
  money?: number
  day?: number
  upgrades?: UpgradeId[]
}

/** Sang một lượt lặn mới từ bất kỳ màn nào. Không ghi gì là tay không: túi 1,2 kg, chưa có que. */
async function newDive({ upgrades = [], ...preset }: Preset = {}) {
  await diver.releaseAll()
  const clean = { phase: 'market', bag: [], money: 0, saleMult: 1, upgrades, bagCapacityKg: demoStats(upgrades).bagKg }
  await session.page.evaluate((state: unknown) => (window as any).__qa.setState(state), { ...clean, ...preset })
  await enterSea(session, /Ngày mới/)
  await waitForRespawn()
}

async function place({ x, y, z }: Vec, yaw = Math.PI, pitch = 0) {
  await session.page.evaluate((spot: number[]) => (window as any).__qa.place(...spot, false), [x, y, z, yaw, pitch])
  await diver.wait(0.15)
}

const placeFacing = (spot: Vec, target: Vec) => {
  const dx = target.x - spot.x
  const dz = target.z - spot.z
  return place(spot, Math.atan2(-dx, -dz), Math.atan2(target.y + 0.08 - spot.y, Math.hypot(dx, dz)))
}

/** Đặt thợ lặn trước mặt con vật (ahead âm là sau lưng) và nhìn vào nó. */
async function placeBy(index: number, { ahead, above }: { ahead: number; above: number }) {
  const { position, yaw } = await again(index)
  const spot = { x: position.x + Math.sin(yaw) * ahead, y: position.y + above, z: position.z + Math.cos(yaw) * ahead }
  await placeFacing(spot, position)
}

async function pokeTwice(index: number) {
  await placeBy(index, DEN_MOUTH)
  await diver.poke()
  await diver.wait(0.9)
  assert.equal((await again(index)).state, 'idle', 'chọc một lần tôm chưa ra')
  await diver.poke()
  await diver.wait(1.2)
  assert.equal((await again(index)).state, 'lured', 'chọc hai lần tôm bò ra')
}

/** Chờ tới khi còn đúng ngần ấy giây hơi. */
async function breatheDownTo(seconds: number) {
  await diver.wait((await diver.read()).oxygen - seconds)
}

async function boardAndSell() {
  await place({ x: 0.8, y: 0.1, z: 2.2 })
  await diver.grab(1)
  assert.equal((await diver.read()).phase, 'market', 'giữ nút cạnh thuyền thì lên thuyền')
  await press(session, /Bán hết/)
  return (await diver.read()).money
}

interface Track {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  aboveSand: number
}

/** Chạy từng khung hình và ghi lại chỗ xa nhất, chỗ sát đáy nhất. */
function track(seconds: number): Promise<Track> {
  return session.page.evaluate((total: number) => {
    const { game } = (window as any).__qa
    const clock = (window as any).__clock
    const result = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, aboveSand: Infinity }
    for (let left = Math.round(total * 30); left > 0; left--) {
      clock.step(1 / 30, 1 / 30)
      const { x, y, z } = game.player.position
      result.minX = Math.min(result.minX, x)
      result.maxX = Math.max(result.maxX, x)
      result.minZ = Math.min(result.minZ, z)
      result.maxZ = Math.max(result.maxZ, z)
      result.aboveSand = Math.min(result.aboveSand, y - game.world.site.height(x, z))
    }
    return result
  }, seconds)
}

test('hơi tụt 1 mỗi giây, bơi nhanh tụt 1,8', async () => {
  await newDive()
  await place(OPEN_WATER)
  const start = (await diver.read()).oxygen
  await diver.wait(5)
  const still = (await diver.read()).oxygen
  near((start - still) / 5, 1, 0.05, 'đứng yên')
  await diver.hold('forward', true)
  await diver.hold('sprint', true)
  await diver.wait(1.5)
  const fast = (await diver.read()).oxygen
  await diver.wait(5)
  near((fast - (await diver.read()).oxygen) / 5, 1.8, 0.08, 'bơi nhanh')
  await diver.releaseAll()
})

test('tạm dừng thì hơi, vị trí và tôm đứng yên', async () => {
  await newDive({ upgrades: KIT })
  const lobster = await find('green_lobster')
  await pokeTwice(lobster.index)
  await place(OPEN_WATER)
  await diver.hold('forward', true)
  await diver.wait(1)
  await session.page.keyboard.press('KeyP')
  const paused = await diver.read()
  assert.equal(paused.phase, 'paused')
  await diver.wait(10)
  const later = await diver.read()
  assert.equal(later.oxygen, paused.oxygen)
  assert.equal(later.shiftLeft, paused.shiftLeft)
  assert.deepEqual(later.position, paused.position)
  assert.deepEqual(later.creatures[lobster.index], paused.creatures[lobster.index])
  await diver.releaseAll()
  await press(session, /^Lặn tiếp$/)
  await diver.wait(1)
  const resumed = await diver.read()
  assert.equal(resumed.phase, 'diving')
  near(paused.oxygen - resumed.oxygen, 1, 0.15, 'hơi tụt sau khi lặn tiếp 1 giây')
})

test('nổi lên thì đầy hơi sau 3 giây', async () => {
  await newDive()
  await place(OPEN_WATER)
  await breatheDownTo(5)
  await diver.hold('up', true)
  for (let i = 0; i < 40 && !(await diver.read()).atSurface; i++) await diver.wait(0.1)
  await diver.releaseAll()
  await diver.wait(1)
  assert.ok((await diver.read()).oxygen < DIVE.airMaxSec * 0.6, 'sau 1 giây chưa đầy')
  await diver.wait(2.2)
  assert.equal((await diver.read()).oxygen, DIVE.airMaxSec)
})

test('hết hơi 5 giây thì ngất, mất 200.000đ, hàng còn đủ', async () => {
  await newDive({ money: 500_000, bag: itemsOf('top_shell', 0.4, 2), upgrades: ['mask_old'] })
  await place(OPEN_WATER)
  await breatheDownTo(0)
  await diver.wait(4.7)
  assert.equal((await diver.read()).phase, 'diving', 'chưa đủ 5 giây')
  await diver.wait(0.6)
  const state = await diver.read()
  assert.equal(state.phase, 'blackout')
  assert.equal(state.money, 300_000)
  assert.equal(state.bag.length, 2)
  assert.equal(state.saleMult, 0.5)
})

test('chưa có kính mà ngất thì không mất tiền cứu, hàng vẫn nửa giá', async () => {
  await newDive({ money: 150_000, bag: itemsOf('top_shell', 0.4, 2) })
  await place(OPEN_WATER)
  await breatheDownTo(0)
  await diver.wait(5.3)
  const state = await diver.read()
  assert.equal(state.phase, 'blackout')
  assert.equal(state.money, 150_000)
  assert.equal(state.bag.length, 2)
  assert.equal(state.saleMult, 0.5)
})

test('hết hơi nhưng kịp chạm mặt nước thì không ngất', async () => {
  await newDive({ money: 500_000 })
  await place({ ...OPEN_WATER, y: -3 })
  await breatheDownTo(0)
  await diver.hold('up', true)
  await diver.wait(4.6)
  await diver.releaseAll()
  await diver.wait(3)
  const state = await diver.read()
  assert.equal(state.phase, 'surface')
  assert.equal(state.money, 500_000)
  assert.equal(state.oxygen, DIVE.airMaxSec)
  await place(OPEN_WATER)
  await diver.wait(6)
  assert.equal((await diver.read()).phase, 'diving', 'lặn lại thì 5 giây ngất tính từ đầu')
})

test('đang giữ bắt thì hết hơi: không bắt được, con vật còn nguyên', async () => {
  await newDive()
  const shell = await find('top_shell')
  await placeBy(shell.index, { ahead: 0.3, above: 0.7 })
  await breatheDownTo(0.25)
  await diver.hold('grab', true)
  await diver.wait(2)
  const state = await diver.read()
  assert.equal(state.oxygen, 0)
  assert.equal(state.bag.length, 0)
  assert.equal(state.grabProgress, null, 'vòng giữ phải tắt')
  assert.equal(state.creatures[shell.index].state, 'idle')
  await diver.wait(3.6)
  assert.equal((await diver.read()).phase, 'blackout', 'giữ nút không hoãn được việc ngất')
})

test('túi đầy ốc thì bỏ bớt ốc lấy tôm', async () => {
  await newDive({ bag: itemsOf('top_shell', 0.5, 8), upgrades: KIT })
  const lobster = await find('green_lobster')
  await pokeTwice(lobster.index)
  await placeBy(lobster.index, OVER_BACK)
  await diver.grab(0.5)
  const { bag, creatures } = await diver.read()
  assert.deepEqual(bag.filter(isSpecies('green_lobster')).map((item: any) => item.weightKg), [lobster.weightKg])
  assert.equal(bag.length, 1 + Math.floor((4 - lobster.weightKg) / 0.5 + 1e-6), 'chỉ bỏ vừa đủ ốc')
  assert.ok(bagKg(bag) <= 4 + 1e-6, `túi nặng ${bagKg(bag)} kg`)
  assert.equal(creatures[lobster.index].state, 'grabbed')
})

test('túi đầy hàng đắt thì báo đầy, ốc và tôm vẫn còn đó', async () => {
  await newDive({ bag: itemsOf('green_lobster', 1, 4), upgrades: KIT })
  const before = (await diver.read()).bag
  const shell = await find('top_shell')
  await placeBy(shell.index, { ahead: 0.3, above: 0.7 })
  await diver.grab(0.7)
  await session.page.getByText('Túi đầy rồi').waitFor({ timeout: 3000 })
  const lobster = await find('green_lobster')
  await pokeTwice(lobster.index)
  await placeBy(lobster.index, OVER_BACK)
  await diver.grab(0.5)
  await diver.wait(7)
  const state = await diver.read()
  assert.deepEqual(state.bag, before)
  for (const { index } of [shell, lobster]) {
    assert.equal(state.creatures[index].state, 'idle')
    assert.ok(await isVisible(index))
  }
})

test('chưa mua túi thì hai tay chỉ giữ được 1,2 kg', async () => {
  await newDive({ bag: itemsOf('green_lobster', 0.55, 2) })
  const shell = await find('top_shell')
  await placeBy(shell.index, { ahead: 0.3, above: 0.7 })
  await diver.grab(0.7)
  await session.page.getByText('Túi đầy rồi').waitFor({ timeout: 3000 })
  const state = await diver.read()
  assert.equal(state.bag.length, 2)
  assert.equal(state.creatures[shell.index].state, 'idle')
})

test('chưa có que thì chọc mấy lần tôm cũng không ra', async () => {
  await newDive({ upgrades: ['mask_old'] })
  const lobster = await find('green_lobster')
  await placeBy(lobster.index, DEN_MOUTH)
  for (let i = 0; i < 3; i++) {
    await diver.poke()
    await diver.wait(1)
  }
  const { state, pokes } = await session.page.evaluate((i: number) => {
    const { prey } = (window as any).__qa.game.world.creatures[i]
    return { state: prey.state, pokes: prey.pokes }
  }, lobster.index)
  assert.deepEqual([state, pokes], ['idle', 0])
})

test('bắt vội trong hang thì gãy râu, bán nửa giá', async () => {
  await newDive()
  const lobster = await find('green_lobster')
  await placeBy(lobster.index, { ahead: 0.5, above: 0.8 })
  await diver.grab(0.5)
  const { bag } = await diver.read()
  assert.equal(bag.length, 1)
  assert.equal(bag[0].damaged, true)
  const halfPrice = (SPECIES.green_lobster.pricePerKg / 2) * lobster.weightKg
  assert.equal(await boardAndSell(), Math.round(halfPrice / 1000) * 1000)
})

test('bắt tôm xong nhặt ốc ngay thì tôm không kẹt lại dưới nước', async () => {
  await newDive({ upgrades: KIT })
  const lobster = await find('green_lobster')
  await pokeTwice(lobster.index)
  const { creatures } = await diver.read()
  const out = creatures[lobster.index].position
  const gap = (creature: any) => Math.hypot(creature.position.x - out.x, creature.position.z - out.z)
  const [shell] = creatures.filter(isSpecies('top_shell')).sort((a: any, b: any) => gap(a) - gap(b))
  // ốc rải ngẫu nhiên nên đem ổ gần nhất lại cạnh con tôm
  Object.assign(shell.position, { x: out.x + 0.6, y: out.y, z: out.z })
  await session.page.evaluate(([i, spot]: any) => {
    Object.assign((window as any).__qa.game.world.creatures[i].prey.position, spot)
  }, [shell.index, shell.position])
  const middle = { x: (out.x + shell.position.x) / 2, y: out.y + 0.8, z: (out.z + shell.position.z) / 2 }
  await placeFacing(middle, out)
  await diver.grab(0.4)
  await diver.aimAt(shell.position)
  await diver.grab(0.6)
  await diver.wait(3)
  const state = await diver.read()
  assert.equal(state.bag.length, 2)
  assert.equal(state.creatures[shell.index].state, 'caught')
  assert.equal(state.creatures[lobster.index].state, 'caught')
  assert.equal(await isVisible(lobster.index), false)
})

test('hai ngày đầu ca lặn 90 giây, từ ngày ba 300 giây', async () => {
  // ván mới, mỗi lần bấm Ngày mới sau khi lặn là thêm một ngày
  for (const [before, seconds] of [[1, 90], [2, 300]]) {
    await newDive()
    await place(OPEN_WATER)
    await newDive({ day: before })
    const { day, shiftLeft } = await diver.read()
    assert.equal(day, before + 1)
    near(shiftLeft, seconds, 2, `ca lặn ngày ${day}`)
  }
})

test('hết ca 300 giây: khóa bắt, nổi lên thì về chợ', async () => {
  await newDive({ day: 3 })
  await place({ ...OPEN_WATER, y: 0.1 })
  await step(session.page, 285, 0.05)
  const floating = await diver.read()
  assert.equal(floating.phase, 'surface')
  assert.equal(floating.oxygen, DIVE.airMaxSec, 'nổi chờ thì hơi luôn đầy')
  const shell = await find('top_shell')
  await placeBy(shell.index, { ahead: 0.3, above: 0.7 })
  await diver.wait(16)
  await diver.grab(1)
  const late = await diver.read()
  assert.equal(late.phase, 'diving', 'hết ca vẫn phải tự ngoi lên')
  assert.equal(late.shiftLeft, 0)
  assert.equal(late.bag.length, 0, 'hết ca thì khóa bắt')
  await diver.hold('up', true)
  await diver.wait(5)
  await diver.releaseAll()
  assert.equal((await diver.read()).phase, 'market')
})

test('bơi hết biên bốn phía vẫn trong bản đồ', async () => {
  await newDive({ upgrades: ['fins_basic'] })
  const halfWidth = REEF.sizeM[0] / 2
  const edges = [
    { x: halfWidth - 6, z: 30, yaw: -Math.PI / 2 },
    { x: 6 - halfWidth, z: 30, yaw: Math.PI / 2 },
    { x: 5, z: REEF.sizeM[1] - 6, yaw: Math.PI },
    { x: halfWidth - 6, z: REEF.sizeM[1] - 6, yaw: -Math.PI * 0.75 },
    { x: 10, z: 0, yaw: 0 },
  ]
  for (const { x, z, yaw } of edges) {
    await place({ x, y: 0.1, z }, yaw)
    await diver.wait(3)
    await place({ x, y: -1.5, z }, yaw)
    await diver.hold('forward', true)
    await diver.hold('sprint', true)
    const path = await track(12)
    await diver.releaseAll()
    const where = `xuất phát (${x}, ${z}): ${JSON.stringify(path)}`
    assert.ok(path.maxX <= halfWidth && path.minX >= -halfWidth, where)
    assert.ok(path.maxZ <= REEF.sizeM[1], where)
    // sau lưng thuyền chừa 7 m rồi mới tới 5 m bị đẩy ngược
    assert.ok(path.minZ >= -12, where)
    assert.ok(path.aboveSand > 0.3, where)
  }
})

test('lao xuống đáy hết sức không lọt dưới cát', async () => {
  await newDive({ upgrades: ['fins_basic'] })
  const spots = [[0.8, 12], [5, 9], [-6, 12], [12, 20], [-14, 24], [18, 36], [-8, 40], [2, 55]]
  for (const [x, z] of spots) {
    await place({ x, y: 0.1, z })
    await diver.wait(3)
    await place({ x, y: -1.5, z }, Math.PI, -1.2)
    await diver.hold('forward', true)
    await diver.hold('sprint', true)
    await diver.hold('down', true)
    const path = await track(6)
    await diver.releaseAll()
    assert.ok(path.aboveSand > 0.3, `tại (${x}, ${z}) mắt chỉ cách cát ${path.aboveSand} m`)
  }
})

test('Vịnh Sương: cua kẹp mất 8 giây hơi, bắt sau lưng thì được', async () => {
  await newDive()
  await session.page.keyboard.press('KeyP')
  await press(session, /Về màn hình chính/)
  await enterSea(session, /Thử Vịnh Sương/)
  await waitForRespawn()
  const crab = await find('king_crab')
  await placeBy(crab.index, { ahead: 0.8, above: 0.4 })
  const start = (await diver.read()).oxygen
  await diver.wait(2)
  const waited = (await diver.read()).oxygen
  await diver.hold('grab', true)
  await diver.wait(2)
  await diver.hold('grab', false)
  const pinched = await diver.read()
  near(waited - pinched.oxygen - (start - waited), pinchLoss(FJORD.king_crab.airLoss, FJORD.airMaxSec), 0.3, 'hơi mất thêm vì bị kẹp')
  assert.equal(pinched.bag.length, 0)
  assert.equal(pinched.creatures[crab.index].state, 'flee', 'kẹp xong cua bỏ chạy')
  await diver.wait(17)
  assert.equal((await again(crab.index)).state, 'idle', 'cua quay lại chỗ cũ')
  await placeBy(crab.index, { ahead: -0.8, above: 0.4 })
  await diver.grab(1.7)
  const { bag } = await diver.read()
  assert.equal(bag.length, 1)
  assert.equal(bag[0].species, 'king_crab')
})

test('suốt các bài trên không có lỗi JavaScript', () => {
  assert.deepEqual(session.errors, [])
})

test('điện thoại: túi đầy thì báo, hết hơi vẫn kịp bấm nổi lên', async () => {
  await open('phone')
  await newDive({ money: 500_000, bag: itemsOf('green_lobster', 1, 4), upgrades: KIT })
  const shell = await find('top_shell')
  await placeBy(shell.index, { ahead: 0.3, above: 0.7 })
  await diver.grab(0.7)
  await session.page.getByText('Túi đầy rồi').waitFor({ timeout: 3000 })
  assert.equal((await again(shell.index)).state, 'idle')
  await breatheDownTo(0)
  await diver.hold('up', true)
  await diver.wait(4.6)
  await diver.releaseAll()
  await diver.wait(3)
  const state = await diver.read()
  assert.equal(state.phase, 'surface')
  assert.equal(state.money, 500_000)
  assert.equal(state.bag.length, 4)
  assert.deepEqual(session.errors, [])
})
