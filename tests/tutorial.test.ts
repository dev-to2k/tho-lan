import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import * as React from 'react'
import {
  addCatch, backToTitle, buyUpgrade, finishDive, handleBlackout, newDay, newGame, pause, resume, sellAll,
} from '../src/game/actions.ts'
import { SPECIES } from '../src/game/balance.ts'
import { getState, setState } from '../src/game/store.ts'
import type { Phase, SpeciesId } from '../src/game/types.ts'
import { getProgress, resetProgress, setProgress } from '../src/story/progress.ts'
import { startTutorial } from '../src/story/tutorial.ts'
import type { StoryGame } from '../src/story/types.ts'
import { getView, setView } from '../src/story/view.ts'
import { setUi, useUi as readUi } from '../src/ui/uiState.ts'
import { createPrey, pokePrey, updatePrey } from '../src/world/prey.ts'

const memory = new Map<string, string>()
let writes = 0
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (key === 'tho-lan.story') writes += 1
      memory.set(key, value)
    },
  },
})

const START = { x: 0.8, y: 0.1, z: 2.2 }

function creature(species: SpeciesId, x: number, y: number, z: number) {
  const prey = createPrey(SPECIES[species], { x, y, z }, 0)
  return {
    species,
    prey,
    get visible() {
      return prey.state !== 'hidden' && prey.state !== 'caught'
    },
  }
}

const spawn = () => [creature('top_shell', 2, -3, 9), creature('green_lobster', 0, -4, 30)]

const body = { ...START, yaw: Math.PI, pitch: -0.25 }
const game = {
  player: {
    get position() {
      return { x: body.x, y: body.y, z: body.z }
    },
    get yaw() {
      return body.yaw
    },
    get pitch() {
      return body.pitch
    },
    speed: 0,
    get atSurface() {
      return body.y > -0.12
    },
  },
  world: { creatures: spawn() },
} as unknown as StoryGame

startTutorial(game)

/** Engine rải con mới rồi mới đặt lại người chơi */
function respawn() {
  game.world.creatures = spawn()
  Object.assign(body, START, { yaw: Math.PI, pitch: -0.25 })
  tick()
}

/** Một nhịp của engine */
function tick(move: Partial<typeof body> = {}, air = getState().oxygen) {
  Object.assign(body, move)
  const phase: Phase = game.player.atSurface ? 'surface' : 'diving'
  setState({ phase, oxygen: air, depth: Math.max(0, -body.y), shiftLeft: getState().shiftLeft - 0.1 })
}

/** uiState chỉ cho đọc qua hook, nên giả phần ruột của React để gọi hook ngoài giao diện */
const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE
internals.H = { useSyncExternalStore: (_: unknown, read: () => unknown) => read() }
const toastText = () => readUi((state) => state.toast?.text ?? '')

const hint = () => getView().hint?.id ?? null
const coach = () => getView().coach
const done = () => getProgress().tutorialDone
const lobster = () => game.world.creatures[1].prey
const finish = (...ids: string[]) => setProgress({ tutorialDone: ids })

beforeEach(() => {
  setView({ scene: null, subtitles: [] })
  setUi({ toast: null })
  backToTitle()
  resetProgress()
  newGame()
  // đủ đồ để học bắt tôm, ca ngày thường
  setState({ upgrades: ['mask_old', 'bag_net', 'tool_lure'], bagCapacityKg: 4, shiftLeft: 180 })
  respawn()
})

test('năm phút đầu đi đúng thứ tự từ nhìn quanh tới ngày mới', () => {
  assert.equal(hint(), 'look')
  assert.equal(getView().subtitles[0].text, 'Thở cho đều. Bơi từ từ thôi.')
  setView({ subtitles: [] })
  tick({ yaw: Math.PI + 0.4 })
  assert.equal(hint(), 'look')
  tick({ yaw: Math.PI + 0.6 })
  assert.equal(hint(), 'swim')
  tick({ z: 4.2 })
  tick({ z: 6.3 })
  assert.equal(hint(), 'dive')
  tick({ y: -2.1 })
  assert.equal(hint(), 'pickup')
  assert.equal(getView().subtitles.length, 1)

  addCatch('top_shell', 0.5)
  assert.equal(hint(), null)
  tick({}, 22)
  assert.equal(hint(), 'breathe')
  tick({ y: 0.1 }, 30)
  assert.equal(hint(), 'breathe')
  tick({}, 45)
  assert.equal(hint(), 'find_lobster')

  tick({ x: 0, y: -3.5, z: 25 })
  assert.equal(hint(), 'sneak')
  tick({ z: 28.5 })
  assert.equal(hint(), 'lure')
  pokePrey(lobster())
  tick()
  assert.equal(hint(), 'lure')
  pokePrey(lobster())
  tick()
  assert.equal(hint(), 'grab')
  lobster().state = 'caught'
  addCatch('green_lobster', 0.9)
  assert.equal(hint(), 'surface')

  tick(START)
  finishDive()
  assert.equal(hint(), null)
  assert.equal(coach(), 'sell')
  sellAll()
  assert.equal(coach(), 'buy')
  buyUpgrade('fins_basic')
  assert.equal(coach(), 'next_day')
  newDay()
  assert.equal(coach(), null)
  assert.equal(done().length, 13)
  respawn()
  assert.equal(hint(), null)
})

test('làm trước thì bước đó tự xong, không nhắc lại', () => {
  tick({ x: 2, y: -2.8, z: 8 })
  addCatch('top_shell', 0.4)
  assert.deepEqual(done(), ['swim', 'dive', 'pickup'])
  assert.equal(hint(), 'look')
  tick({ yaw: 0 })
  assert.equal(hint(), null)
})

test('còn nửa hơi thì nhắc thở trước mọi việc khác, một lần là đủ', () => {
  tick({ y: -1 }, 23)
  assert.equal(hint(), 'look')
  tick({}, 22.5)
  assert.equal(hint(), 'breathe')
  tick({ y: 0.1 }, 45)
  assert.equal(hint(), 'look')
  tick({ y: -1 }, 20)
  assert.equal(hint(), 'look')
})

test('ngất không tính là đã biết thở hay đã tự về thuyền', () => {
  tick({ y: -1 }, 10)
  handleBlackout()
  assert.equal(hint(), null)
  finishDive()
  newDay()
  respawn()
  assert.ok(!done().includes('breathe'))
  assert.ok(!done().includes('surface'))
})

test('sắp hết ca hoặc túi đầy thì nhắc về thuyền', () => {
  finish('look', 'swim', 'dive', 'pickup', 'breathe', 'find_lobster')
  tick()
  assert.equal(hint(), null)
  setState({ shiftLeft: 22 })
  assert.equal(hint(), 'surface')
  setState({ shiftLeft: 200 })
  assert.equal(hint(), null)
  setState({ bagCapacityKg: 4 })
  for (let i = 0; i < 8; i++) addCatch('top_shell', 0.5)
  assert.equal(hint(), 'surface')
})

test('chưa có que: không dạy bắt tôm, ca 90 giây thì gần cuối mới nhắc về', () => {
  setState({ upgrades: [], bagCapacityKg: 1.2, shiftLeft: 90 })
  finish('look', 'swim', 'dive', 'pickup', 'breathe')
  tick({ x: 0, y: -3.5, z: 28.5 })
  assert.equal(hint(), null)
  setState({ shiftLeft: 30 })
  assert.equal(hint(), null)
  setState({ shiftLeft: 22 })
  assert.equal(hint(), 'surface')
})

test('tay trắng: bán xong nhắc mua cái kính, mua là xong bước', () => {
  setState({ upgrades: [] })
  addCatch('top_shell', 0.5)
  finishDive()
  setState({ money: 200_000 })
  sellAll()
  assert.equal(coach(), 'buy')
  buyUpgrade('mask_old')
  assert.equal(coach(), 'next_day')
})

test('chưa đủ tiền thì bỏ qua bước mua, hôm sau đủ tiền mới nhắc', () => {
  addCatch('top_shell', 0.5)
  finishDive()
  sellAll()
  assert.equal(coach(), 'next_day')
  newDay()
  assert.ok(!done().includes('buy'))
  respawn()
  finishDive()
  setState({ money: 800_000 })
  assert.equal(coach(), 'buy')
  newDay()
  assert.ok(done().includes('buy'))
})

test('lời chú Tư nhường phụ đề đang hiện và không nói lại', () => {
  const line = { speaker: 'npc_hai' as const, text: 'Đang nói' }
  setView({ subtitles: [line] })
  tick({ y: -2, yaw: 0 }, 20)
  assert.equal(hint(), 'breathe')
  assert.deepEqual(getView().subtitles, [line])
  setView({ subtitles: [] })
  pause()
  assert.equal(hint(), null)
  resume()
  assert.equal(hint(), 'breathe')
  assert.equal(getView().subtitles.length, 0)
})

test('tôm về hang: nhắc tối đa hai lần', () => {
  tick({ x: 0, y: -3.5, z: 28.5 })
  const letItGoHome = () => {
    setUi({ toast: null })
    pokePrey(lobster())
    pokePrey(lobster())
    for (let i = 0; i < 80; i++) {
      updatePrey(lobster(), { position: body, speed: 0, lampOnPrey: false }, 0.1)
      tick()
    }
    return toastText()
  }
  assert.match(letItGoHome(), /^Chậm quá/)
  assert.match(letItGoHome(), /^Chậm quá/)
  assert.equal(letItGoHome(), '')
})

test('gãy râu: nhắc sau khi dòng báo giá đã tắt, chưa tính là bắt được', () => {
  addCatch('green_lobster', 0.5, true)
  tick()
  assert.equal(toastText(), '')
  for (let i = 0; i < 40; i++) tick()
  assert.match(toastText(), /^Gãy râu/)
  assert.ok(!done().includes('grab'))
})

test('ván mới nhắc lại từ đầu, không dính vị trí của lượt trước', () => {
  tick({ x: 0, y: -3.5, z: 28.5, yaw: 0 })
  assert.ok(done().includes('sneak'))
  backToTitle()
  newGame()
  resetProgress()
  tick()
  assert.deepEqual(done(), [])
  respawn()
  assert.deepEqual(done(), [])
  assert.equal(hint(), 'look')
})

test('đang có cảnh thì đứng yên, việc đã làm vẫn được nhớ', () => {
  const scene = { id: 's', trigger: '', target: null, once: true, priority: 0, lines: [] }
  addCatch('top_shell', 0.5)
  setView({ scene })
  const before = getView()
  finishDive()
  assert.equal(getView(), before)
  assert.ok(!done().includes('surface'))
  setView({ scene: null })
  sellAll()
  assert.ok(done().includes('surface'))
  assert.ok(done().includes('sell'))
})

test('không có gì đổi thì không ghi gì', () => {
  tick()
  const view = getView()
  const progress = getProgress()
  writes = 0
  for (let i = 0; i < 50; i++) tick()
  assert.equal(getView(), view)
  assert.equal(getProgress(), progress)
  assert.equal(writes, 0)
})

test('ván cũ đã học xong thì im lặng', () => {
  const all = ['look', 'swim', 'dive', 'pickup', 'breathe', 'find_lobster', 'sneak', 'lure', 'grab', 'surface', 'sell', 'buy', 'next_day']
  finish(...all)
  tick({ y: -2 }, 10)
  assert.equal(hint(), null)
  addCatch('top_shell', 0.5)
  finishDive()
  assert.equal(coach(), null)
  assert.deepEqual(done(), all)
})
