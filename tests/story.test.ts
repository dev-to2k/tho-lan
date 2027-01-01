import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import {
  addCatch, backToTitle, buyUpgrade, continueGame, finishDive, handleBlackout, newDay, newGame, resume, startBay, startDive,
} from '../src/game/actions.ts'
import { SPECIES } from '../src/game/balance.ts'
import { emit, getState, setState } from '../src/game/store.ts'
import type { Phase } from '../src/game/types.ts'
import data from '../src/story/data/dialogue.json' with { type: 'json' }
import tutorial from '../src/story/data/tutorial.json' with { type: 'json' }
import { advanceLine, signal, skipScene, startStory } from '../src/story/director.ts'
import { getProgress, resetProgress, setProgress } from '../src/story/progress.ts'
import { barkFor, dayScene, findScene, linesFor, sceneFor } from '../src/story/script.ts'
import type { StoryGame } from '../src/story/types.ts'
import { getView, setView } from '../src/story/view.ts'

const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) },
})

const page = Object.assign(new EventTarget(), {
  pointerLockElement: null as object | null,
  documentElement: { dataset: {} },
  exitPointerLock() {
    page.pointerLockElement = null
  },
})
Object.defineProperty(globalThis, 'document', { configurable: true, value: page })

const game = {
  player: { position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, speed: 0, atSurface: true },
  world: { creatures: [] },
} as unknown as StoryGame
startStory(game)

const ALL_STEPS = tutorial.steps.map((step) => step.id)
const OPENING = ['open_scale', 'open_boat', 'open_job', 'open_tu', 'zone_reef_intro', 'ch0_enter']
const MORNINGS = data.scenes.filter((scene) => scene.trigger === 'day_start').map((scene) => scene.id)

/** Cảnh mở trong microtask, chờ một nhịp cho nó chạy xong. */
const settle = () => new Promise((resolve) => setImmediate(resolve))
const sceneId = () => getView().scene?.id ?? null
const shownTexts = () => getView().subtitles.map((line) => line.text)
const textsOf = (id: string) => data.scenes.find((scene) => scene.id === id)!.lines.map((line) => line.text)
const barkTexts = (situation: string) => data.barks.filter((bark) => bark.situation === situation).flatMap((bark) => bark.lines)
const saysBark = (situation: string) => shownTexts().some((text) => barkTexts(situation).includes(text))

async function skipAll() {
  const ids: string[] = []
  for (let id = sceneId(); id; id = sceneId()) {
    ids.push(id)
    skipScene()
    await settle()
  }
  return ids
}

/** Đang ở mặt nước, đã qua phần mở đầu. */
async function atSea(seen = OPENING) {
  newGame()
  await settle()
  await skipAll()
  setProgress({ seen, queue: [], chapter: 'ch0', tutorialDone: ALL_STEPS })
  setView({ subtitles: [] })
}

async function goAshore() {
  finishDive()
  await settle()
}

async function nextMorning() {
  startDive()
  await goAshore()
  await skipAll()
  newDay()
  await settle()
}

beforeEach(async () => {
  await settle()
  setState({ phase: 'loading' })
  setState({ phase: 'title' })
  memory.clear()
  resetProgress()
  memory.clear()
  page.pointerLockElement = null
})

// --- Dữ liệu thoại ---

test('thoại đúng giới hạn, đúng nhân vật, không trùng id', () => {
  const { maxCharsPerLine, maxLinesPerScene } = data.meta.limits
  const speakers = ['narrator', 'npc_tu', 'npc_ngan', 'npc_may', 'npc_hai', 'npc_erik']
  for (const scene of data.scenes) {
    assert.ok(scene.lines.length > 0 && scene.lines.length <= maxLinesPerScene, scene.id)
    for (const line of scene.lines) {
      assert.ok(line.text.length <= maxCharsPerLine, `${scene.id}: ${line.text}`)
      assert.ok(speakers.includes(line.speaker), scene.id)
    }
  }
  for (const bark of data.barks) {
    assert.ok(speakers.includes(bark.speaker), bark.id)
    assert.ok(bark.lines.length > 0 && bark.lines.every((text) => text.length <= maxCharsPerLine), bark.id)
  }
  const ids = [...data.scenes, ...data.barks].map((item) => item.id)
  assert.equal(new Set(ids).size, ids.length)
})

// --- Chọn cảnh ---

const START = { chapter: 'ch0', seen: [] as string[] }

test('sceneFor: đúng target, bỏ cảnh đã xem và tính năng chưa có', () => {
  assert.equal(sceneFor('first_catch', 'green_lobster', [])?.id, 'catch_green_lobster')
  assert.equal(sceneFor('first_catch', 'green_lobster', ['catch_green_lobster']), null)
  assert.equal(sceneFor('blackout', 'zone_reef', [])?.id, 'blackout_first')
  assert.equal(sceneFor('egg_release', 'ornate_lobster', []), null)
  const hasCrab = Object.hasOwn(SPECIES, 'blue_crab')
  assert.equal(sceneFor('first_catch', 'blue_crab', []) !== null, hasCrab)
  assert.equal(barkFor('crab_pinched', null, START) !== null, hasCrab)
})

test('dayScene: phát bù mạch chính của chặng cũ, bỏ cảnh phụ khi rời chặng', () => {
  const seenCh0 = MORNINGS.filter((id) => data.scenes.some((scene) => scene.id === id && scene.target === 'ch0'))
  assert.equal(dayScene('ch1', seenCh0.filter((id) => id !== 'day_ledger_h'))?.id, 'day_ledger_h')
  const beforeWages = [...seenCh0, 'day_ask_ngan', 'day_rumor', 'day_tu_tells', 'day_may_letter']
  assert.equal(dayScene('ch2', beforeWages)?.id, 'day_hai_wages')
  assert.equal(dayScene('ch3', beforeWages)?.id, 'day_hai_confess')
  assert.equal(dayScene('ch0', seenCh0), null)
})

test('Mây lên tỉnh từ ch4 thì không còn nói ở nhà', () => {
  const blackout = findScene('blackout_first')!
  assert.ok(linesFor(blackout, 'ch3').some((line) => line.speaker === 'npc_may'))
  assert.ok(linesFor(blackout, 'ch4').every((line) => line.speaker !== 'npc_may'))
  assert.equal(barkFor('blackout_repeat', null, { chapter: 'ch4', seen: [] }), null)
})

test('barkFor: Hải chỉ bắt chuyện sau khi đã gặp', () => {
  const speakers = (seen: string[]) =>
    [0, 0.2, 0.4, 0.6, 0.8, 0.99].map((roll) => barkFor('shore_idle', null, { chapter: 'ch0', seen }, () => roll)?.speaker)
  assert.ok(!speakers([]).includes('npc_hai'))
  assert.ok(speakers(['day_hai_intro']).includes('npc_hai'))
})

test('barkFor: câu của đúng vùng, đủ các câu đều có thể ra', () => {
  const wall = data.barks.find((bark) => bark.id === 'bark_wall')!
  assert.equal(barkFor('dive_start', 'zone_wall', START, () => 0)?.text, wall.lines[0])
  assert.equal(barkFor('dive_start', 'zone_wall', START, () => 0.999)?.text, wall.lines.at(-1))
  assert.equal(barkFor('khong_co', null, START), null)
})

// --- Mở đầu ---

test('ván mới: xóa tiến độ cũ, phát cảnh mở đầu, không mở ngay trong lượt cập nhật', async () => {
  setProgress({ seen: ['open_scale', 'ch1_enter'], queue: ['catch_top_shell'], chapter: 'ch3', tutorialDone: ALL_STEPS })
  newGame()
  assert.equal(sceneId(), null)
  assert.equal(getState().phase, 'surface')
  await settle()
  assert.equal(sceneId(), 'open_scale')
  assert.equal(getState().phase, 'paused')
  assert.deepEqual(getProgress(), { seen: ['open_scale'], queue: ['open_job', 'open_tu'], chapter: 'ch0', tutorialDone: [] })
})

test('xem hết từng câu hay bỏ qua giữa chừng đều chơi tiếp được', async () => {
  newGame()
  await settle()
  advanceLine()
  assert.equal(getView().lineIndex, 1)
  skipScene()
  assert.equal(sceneId(), null)
  assert.equal(getState().phase, 'surface')
  await settle()
  assert.deepEqual(await skipAll(), ['open_job', 'open_tu'], 'chưa có bến thì mở màn phát nối nhau')
  assert.equal(getState().phase, 'surface')

  setState({ phase: 'title' })
  newGame()
  await settle()
  for (const id of ['open_scale', 'open_job', 'open_tu']) {
    assert.equal(sceneId(), id)
    textsOf(id).forEach(() => advanceLine())
    await settle()
  }
  assert.equal(sceneId(), null)
  assert.equal(getState().phase, 'surface')
  advanceLine()
  skipScene()
  assert.equal(getState().phase, 'surface')
})

test('khóa trỏ tới lúc cảnh đang mở thì nhả ra, hết cảnh thì để yên', async () => {
  newGame()
  await settle()
  page.pointerLockElement = {}
  page.dispatchEvent(new Event('pointerlockchange'))
  assert.equal(page.pointerLockElement, null)
  skipScene()
  page.pointerLockElement = {}
  page.dispatchEvent(new Event('pointerlockchange'))
  assert.notEqual(page.pointerLockElement, null)
})

test('save có từ trước cốt truyện: bỏ qua mở đầu và hướng dẫn', async () => {
  await atSea()
  setState({ totalEarned: 500_000, day: 3 })
  await goAshore()
  backToTitle()
  memory.delete('tho-lan.story')
  resetProgress()
  memory.delete('tho-lan.story')
  continueGame()
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(getProgress().seen, OPENING)
  assert.deepEqual(getProgress().tutorialDone, ALL_STEPS)
})

test('chơi tiếp đọc lại đúng cảnh đã xem và hàng chờ', async () => {
  await atSea()
  addCatch('top_shell', 0.5)
  await nextMorning()
  setProgress({ queue: ['catch_green_lobster'], chapter: 'ch1' })
  const before = getProgress()
  const stored = memory.get('tho-lan.story')!
  backToTitle()
  resetProgress()
  memory.set('tho-lan.story', stored)
  continueGame()
  await settle()
  assert.deepEqual(getProgress(), before)
})

test('về màn chính thì dọn sạch cảnh và phụ đề', async () => {
  newGame()
  await settle()
  setView({ subtitles: [{ speaker: 'npc_tu', text: 'x' }] })
  backToTitle()
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(getView().subtitles, [])
  resume()
  assert.equal(getState().phase, 'title')
})

// --- Ở bờ ---

test('con đầu tiên: ghi nhận dưới nước, phát ở bờ, chỉ một lần', async () => {
  await atSea()
  startDive()
  addCatch('green_lobster', 0.8)
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(getProgress().queue, ['catch_green_lobster'])
  await goAshore()
  assert.equal(getState().phase, 'market')
  assert.deepEqual(await skipAll(), ['catch_green_lobster'])
  assert.equal(getState().phase, 'market')
  addCatch('green_lobster', 0.8)
  await settle()
  assert.equal(sceneId(), null)
})

test('tối đa 2 cảnh mỗi lần về bờ, cảnh quan trọng trước, phần còn lại chờ lần sau', async () => {
  await atSea(['open_scale', 'zone_reef_intro', ...MORNINGS])
  startDive()
  addCatch('top_shell', 0.5)
  addCatch('green_lobster', 0.8)
  handleBlackout()
  await goAshore()
  assert.deepEqual(await skipAll(), ['blackout_first', 'ch0_enter'])
  assert.deepEqual(getProgress().queue, ['catch_top_shell', 'catch_green_lobster'])
  newDay()
  await settle()
  assert.equal(sceneId(), null)
  startDive()
  await goAshore()
  assert.deepEqual(await skipAll(), ['catch_green_lobster', 'catch_top_shell'])
  assert.deepEqual(getProgress().queue, [])
})

test('ch0_enter chờ lần đầu về bờ có hàng', async () => {
  await atSea(['open_scale', 'zone_reef_intro', ...MORNINGS, 'catch_top_shell'])
  startDive()
  await goAshore()
  assert.equal(sceneId(), null)
  newDay()
  addCatch('top_shell', 0.5)
  await goAshore()
  assert.equal(sceneId(), 'ch0_enter')
})

test('mua đồ lần đầu phát ngay, kể cả khi đã hết lượt cảnh', async () => {
  await atSea()
  addCatch('top_shell', 0.5)
  addCatch('green_lobster', 0.5)
  await goAshore()
  assert.equal((await skipAll()).length, 2)
  signal('first_buy', 'tank_small')
  await settle()
  assert.deepEqual(await skipAll(), ['buy_tank_small'])
  setState({ money: 800_000 })
  buyUpgrade('fins_basic')
  await settle()
  assert.equal(sceneId(), null)
})

test('mua túi thì được tặng que: mỗi món một cảnh', async () => {
  await atSea()
  await goAshore()
  setState({ money: 350_000 })
  buyUpgrade('mask_old')
  buyUpgrade('bag_net')
  await settle()
  assert.deepEqual(await skipAll(), ['buy_mask_old', 'buy_bag_net', 'gift_tool_lure'])
})

test('thuyền của cha hạ thủy: vào chặng 1 ngay, kể cả khi đã hết lượt cảnh', async () => {
  await atSea()
  addCatch('top_shell', 0.5)
  addCatch('green_lobster', 0.5)
  await goAshore()
  assert.equal((await skipAll()).length, 2)
  signal('chapter_enter', 'ch1')
  await settle()
  assert.deepEqual(await skipAll(), ['ch1_enter'])
})

test('signal từ nhóm khác: xong hợp đồng rồi mới vào chặng, không lùi chặng', async () => {
  await atSea()
  await goAshore()
  signal('chapter_enter', 'ch5')
  signal('contract_done', 'ch5')
  await settle()
  assert.deepEqual(await skipAll(), ['contract5_done', 'ch5_enter'])
  signal('chapter_enter', 'ch2')
  assert.equal(getProgress().chapter, 'ch5')
  signal('contract_fail', null)
  assert.ok(saysBark('contract_fail'))
})

// --- Ngày mới ---

test('ngày mới phát một cảnh, hết cảnh thì nói một câu', async () => {
  await atSea()
  await nextMorning()
  assert.equal(sceneId(), null, 'chưa bắt được tôm thì chỉ có cảnh theo việc')
  setView({ subtitles: [] })
  setProgress({ seen: [...OPENING, 'catch_green_lobster'] })
  await nextMorning()
  const expected = dayScene('ch0', OPENING)!.id
  assert.equal(sceneId(), expected)
  assert.equal(getState().phase, 'paused')
  assert.deepEqual(await skipAll(), [expected])
  assert.equal(getState().phase, 'surface')
  assert.ok(!saysBark('day_start_generic'))

  setProgress({ seen: [...OPENING, ...MORNINGS] })
  await nextMorning()
  assert.equal(sceneId(), null)
  assert.ok(saysBark('day_start_generic'))
})

test('rời thuyền khi chưa lặn thì chưa sang ngày, không phát gì', async () => {
  await atSea()
  await goAshore()
  newDay()
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(shownTexts(), [])
})

test('cảnh giao hợp đồng thế chỗ cảnh đầu ngày, cảnh kết nhường mạch chính', async () => {
  await atSea([...OPENING, 'catch_green_lobster'])
  signal('contract_start', 'ch5')
  signal('ending', null)
  await nextMorning()
  assert.deepEqual(await skipAll(), ['contract5_start'])
  await nextMorning()
  assert.deepEqual(await skipAll(), [dayScene('ch0', OPENING)!.id])
  setProgress({ seen: [...OPENING, ...MORNINGS] })
  await nextMorning()
  assert.deepEqual(await skipAll(), ['ending'])
})

// --- Bến đi lại được ---

/** types.ts chưa có phase của bến, giả đúng thứ tự trong noi-ben-vao-game.md */
const moveTo = (phase: string, more: Partial<ReturnType<typeof getState>> = {}) => setState({ phase: phase as Phase, ...more })

async function told(trigger: string, target: string) {
  signal(trigger, target)
  await settle()
  return skipAll()
}

test('ngày đầu ở bến: mở màn, nhận việc, lội bãi, cân, mua kính, ăn tối', async () => {
  setState({ day: 1, totalEarned: 0, bag: [] })
  moveTo('shore')
  await settle()
  assert.deepEqual(await skipAll(), ['open_scale'])
  for (const [spot, id] of [['board', 'open_job'], ['beach', 'open_tu']]) {
    assert.deepEqual(await told('opening', spot), [id])
    assert.deepEqual(await told('opening', spot), [], 'chỉ một lần')
  }
  moveTo('surface')
  startDive()
  addCatch('top_shell', 0.3)
  moveTo('shore')
  await settle()
  const evening = await skipAll()
  assert.deepEqual(evening, ['catch_top_shell'], 'ở bến thì chị Ngân chờ tới lúc ra cân mới nói')
  assert.deepEqual(await told('chapter_enter', 'ch0'), ['ch0_enter'])
  moveTo('market')
  assert.deepEqual(await told('job_done', 'job_day1'), ['job_day1_done'])
  assert.deepEqual(await told('first_buy', 'mask_old'), ['buy_mask_old'])
  moveTo('shore')
  assert.deepEqual(await told('job_offer', 'job_day2'), ['job_day2_offer'], 'buổi chiều cùng ngày')
  assert.deepEqual(await told('opening', 'father_boat'), ['open_boat'])
  assert.deepEqual(await told('dinner', 'job_day2'), ['dinner_day1'])
  setState({ day: 2 })
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(await told('job_offer', 'job_day3'), ['job_day3_offer'])
})

test('rời cân quay lại bến hay tạm dừng ở bến không tính là vừa về bờ', async () => {
  await atSea()
  addCatch('top_shell', 0.5)
  addCatch('green_lobster', 0.5)
  moveTo('shore')
  await settle()
  assert.equal((await skipAll()).length, 2)
  setProgress({ queue: ['catch_king_crab'] })
  for (const phase of ['market', 'shore', 'paused', 'shore']) moveTo(phase)
  signal('first_buy', 'tank_small')
  await settle()
  assert.deepEqual(await skipAll(), ['buy_tank_small'], 'chỉ còn cảnh đáp lại việc vừa làm')
})

test('bến: bấm vào người thì họ nói, câu mới thay câu cũ', async () => {
  await atSea()
  moveTo('shore')
  signal('talk', 'npc_tu')
  signal('talk', 'npc_ngan')
  assert.equal(shownTexts().length, 1)
  assert.equal(getView().subtitles[0].speaker, 'npc_ngan')
  setView({ subtitles: [] })
  signal('talk', 'npc_hai')
  assert.deepEqual(shownTexts(), [], 'chưa gặp Hải')
})

test('chuyến thuyền đầu: ông Tư nói bằng phụ đề, không dừng game', async () => {
  await atSea()
  moveTo('shore')
  moveTo('voyage')
  signal('voyage', 'zone_reef')
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(shownTexts(), textsOf('ride_reef_first'))
})

// --- Phụ đề khi lặn ---

test('sắp hết hơi lần đầu: chen ngang, game vẫn chạy, không lặp lại', async () => {
  await atSea()
  startDive()
  setView({ subtitles: [{ speaker: 'npc_tu', text: 'câu cũ' }] })
  setState({ oxygen: getState().oxygenMax * 0.31 })
  assert.deepEqual(shownTexts(), ['câu cũ'])
  setState({ oxygen: getState().oxygenMax * 0.3 })
  assert.deepEqual(shownTexts(), textsOf('low_air_first'))
  assert.equal(getState().phase, 'diving')
  setView({ subtitles: [] })
  setState({ oxygen: 5 })
  assert.deepEqual(shownTexts(), [])
})

test('giới thiệu rạn chờ tới khi biết bơi', async () => {
  await atSea(['start'])
  setProgress({ tutorialDone: [] })
  setState({ depth: 1 })
  assert.ok(!getProgress().seen.includes('zone_reef_intro'))
  setProgress({ tutorialDone: ALL_STEPS })
  setState({ depth: 2 })
  assert.deepEqual(shownTexts(), textsOf('zone_reef_intro'))
  assert.equal(getState().phase, 'surface')
})

test('ngất lần nữa: không có cảnh, lượt lặn sau mới nhắc', async () => {
  await atSea([...OPENING, ...MORNINGS, 'blackout_first'])
  startDive()
  handleBlackout()
  await goAshore()
  assert.equal(sceneId(), null)
  newDay()
  assert.ok(!saysBark('blackout_repeat'))
  startDive()
  assert.ok(saysBark('blackout_repeat'))
  setView({ subtitles: [] })
  setState({ phase: 'surface' })
  startDive()
  assert.deepEqual(shownTexts(), [])
})

test('tôm chạy: nhắc cách nhau 25 giây và không chen câu khác', async () => {
  const clock = mock.method(Date, 'now', () => 1_000_000)
  const scare = () => emit({ type: 'escaped', species: 'green_lobster', reason: 'Bơi nhanh quá, nó giật mình chạy mất' })
  await atSea()
  setView({ subtitles: [{ speaker: 'npc_tu', text: 'câu khác' }] })
  scare()
  assert.deepEqual(shownTexts(), ['câu khác'])
  setView({ subtitles: [] })
  scare()
  assert.ok(saysBark('spooked_by_speed'))
  setView({ subtitles: [] })
  clock.mock.mockImplementation(() => 1_024_999)
  scare()
  assert.deepEqual(shownTexts(), [])
  clock.mock.mockImplementation(() => 1_025_000)
  scare()
  assert.ok(saysBark('spooked_by_speed'))
  clock.mock.restore()
})

// --- Vịnh Sương ---

test('Vịnh Sương: không thoại, không ghi tiến độ', async () => {
  await atSea()
  backToTitle()
  const stored = memory.get('tho-lan.story')
  startBay()
  await settle()
  addCatch('king_crab', 3)
  emit({ type: 'hurt' })
  signal('chapter_enter', 'ch4')
  setState({ oxygen: 1 })
  handleBlackout()
  await settle()
  assert.equal(sceneId(), null)
  assert.deepEqual(shownTexts(), [])
  finishDive()
  assert.equal(getState().phase, 'title')
  assert.equal(memory.get('tho-lan.story'), stored)
})
