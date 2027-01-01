import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import data from '../src/story/data/dialogue.json' with { type: 'json' }

// Chế độ ngày chơi đọc từ địa chỉ trang lúc nạp, nên đặt địa chỉ trước rồi mới import
Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: '', hash: '#ngay' } })
// Câu nói vu vơ trên bến hẹn giờ liên tục, không chặn thì bài thử không bao giờ kết thúc
mock.timers.enable({ apis: ['setTimeout'] })
const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) },
})
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: Object.assign(new EventTarget(), { pointerLockElement: null, documentElement: { dataset: {} }, exitPointerLock() {} }),
})

const { addCatch, backToTitle, finishDive, newGame } = await import('../src/game/actions.ts')
const { buyGear, getCareer, setCareer } = await import('../src/game/career/career.ts')
const { acceptJob, arrive, backToShore, interact, leaveShop, sleep, weighIn } = await import('../src/game/dayActions.ts')
const { endVoyage, getDay } = await import('../src/game/day.ts')
const { getState, setState } = await import('../src/game/store.ts')
const { signal, skipScene, startStory } = await import('../src/story/director.ts')
const { startTutorial } = await import('../src/story/tutorial.ts')
const { getView } = await import('../src/story/view.ts')

const rideLines = data.scenes.find(({ id }) => id === 'ride_reef_first')!.lines.map(({ text }) => text)
const body = { x: 0, y: 0, z: 0 }
const game = {
  player: { position: body, yaw: 0, pitch: 0, speed: 0, atSurface: true },
  world: { creatures: [] as unknown[] },
}
startStory(game as never)
startTutorial(game as never)

const heard: string[] = []
const settle = () => new Promise((resolve) => setImmediate(resolve))

/** Đọc hết cảnh đang chờ, trả về id theo đúng thứ tự đã hiện */
async function listen() {
  await settle()
  const ids: string[] = []
  for (let id = getView().scene?.id; id; id = getView().scene?.id) {
    ids.push(id)
    skipScene()
    await settle()
  }
  heard.push(...ids)
  return ids
}

async function takeTheJob() {
  arrive('board')
  const ids = await listen()
  interact('board')
  acceptJob()
  return ids
}

async function dive(species: 'top_shell' | 'green_lobster', count: number, kg: number) {
  setState({ phase: 'diving' })
  for (let index = 0; index < count; index += 1) addCatch(species, kg)
  finishDive()
  endVoyage()
  return listen()
}

async function weigh() {
  interact('scale')
  weighIn()
  return listen()
}

async function shop(id: Parameters<typeof buyGear>[0]) {
  interact('shop')
  buyGear(id)
  const ids = await listen()
  // kệ nhỏ mở ngay trên bến, có túi rồi mới mở màn chợ
  if (getDay().panel) leaveShop()
  else backToShore()
  return [...ids, ...(await listen())]
}

test('ngày đầu: cảnh nào cũng ra đúng chỗ, đúng lúc', async () => {
  backToTitle()
  newGame()
  assert.deepEqual(await listen(), ['open_scale'])
  assert.equal(getView().hint?.id, 'walk', 'đang vác giỏ thì nhắc cách đi')
  interact('scale')
  setState({ prompt: 'E: nói chuyện' })
  assert.equal(getView().hint, null, 'đặt giỏ xong thì bảng mục tiêu lo')

  assert.deepEqual(await takeTheJob(), ['open_job'])
  arrive('beach')
  assert.deepEqual(await listen(), ['open_tu'])
  interact('beach')
  game.world.creatures = []
  setState({ shiftLeft: 10 })
  assert.equal(getView().hint?.hint, 'Hết ca: bơi vào bờ')
  await dive('top_shell', 2, 0.3)
  assert.deepEqual(await weigh(), ['job_day1_done'])
  assert.deepEqual(await shop('mask_old'), ['buy_mask_old'])

  assert.equal(getDay().part, 'afternoon')
  assert.deepEqual(await takeTheJob(), ['job_day2_offer'])
  interact('beach')
  await dive('top_shell', 2, 0.3)
  assert.deepEqual(await weigh(), ['job_day2_done'])
  assert.deepEqual(await shop('bag_net'), ['buy_bag_net', 'gift_tool_lure'])
  arrive('father_boat')
  assert.deepEqual(await listen(), ['open_boat'])
  arrive('home')
  assert.deepEqual(await listen(), ['dinner_day1'])
  interact('home')
  sleep()
  assert.deepEqual(await listen(), [], 'sáng thứ hai để dành cho chị Ngân giao việc')

  assert.deepEqual(await takeTheJob(), ['job_day3_offer'])
  interact('boat')
  assert.deepEqual(await listen(), [], 'đang ngồi thuyền thì nói bằng phụ đề, không dừng thuyền lại')
  assert.deepEqual(getView().subtitles.map(({ text }) => text).slice(-rideLines.length), rideLines)
  assert.equal(getState().phase, 'voyage')
  endVoyage()
  await dive('green_lobster', 1, 0.8)
  assert.deepEqual(await weigh(), ['job_day3_done'])
})

test('tập thở và hai lần sửa thuyền của cha', async () => {
  signal('activity', 'breath')
  assert.deepEqual(await listen(), ['breath_first'])
  setState({ money: 50_000_000 })
  setCareer({ gear: [...getCareer().gear, 'boat_basket'] })
  await listen()
  assert.deepEqual(await shop('boat_fix_1'), ['buy_boat_fix_1'])
  assert.deepEqual(await shop('boat_fix_2'), ['buy_boat_fix_2'])
})

test('không cảnh nào phát hai lần', () => {
  assert.deepEqual(heard, [...new Set(heard)])
})
