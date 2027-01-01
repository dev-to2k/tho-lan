import data from './data/tutorial.json' with { type: 'json' }
import type { Phase } from '../game/types.ts'
import type { Sense } from './sense.ts'
import type { TutorialStep } from './types.ts'
import { isTrialBay } from '../game/save.ts'
import { getState, onEvent } from '../game/store.ts'
import { createVoice, show } from './guide.ts'
import { getProgress, setProgress } from './progress.ts'
import { getView } from './view.ts'

const STEPS = data.zoneSteps as (TutorialStep & { zone: string })[]
const WALL_DEEP = 12
const FJORD_DEEP = 15
const ORNATE_NEAR = 7
const ORNATE_REACH = 1.8
const CRAB_NEAR = 10
const TURN_BACK_AIR = 1 / 3
const TURN_BACK_DEPTH = 10
const SHALLOW = 6
const STOP_AFTER = 15
const STOP_START = 8
const STOP_TOP = 4
const STOP_SECONDS = 10
/** Nhịp dài hơn mức này là vừa tạm dừng, không tính vào giờ dừng */
const MAX_TICK_SECONDS = 0.5

/** Lên khỏi nước: về chợ, lên bến, hoặc còn đang ngồi thuyền về */
const DIVE_OVER: Phase[] = ['market', 'shore', 'voyage']

/** Những việc một ảnh chụp không thấy được, nhớ trong một lượt lặn. */
const freshDive = () => ({
  deepest: 0,
  lowAir: false,
  stopped: 0,
  pinched: false,
  lastTick: null as number | null,
  /** bước đã hiện, hết lượt thì không hiện lại */
  shown: new Set<string>(),
})

type Dive = ReturnType<typeof freshDive>

interface Moment {
  now: Sense
  dive: Dive
  isDone: (id: string) => boolean
}

interface Rule {
  show: (moment: Moment) => boolean
  done: (moment: Moment) => boolean
}

/** Chung cho cả hai vùng: còn một phần ba hơi thì quay lên */
const TURN_BACK: Rule = {
  show: ({ dive }) => dive.lowAir,
  done: ({ now, dive }) => dive.lowAir && now.depth < SHALLOW,
}

/** Điều kiện của từng bước, chép theo showWhen và doneWhen trong tutorial.json */
const RULES: Record<string, Rule> = {
  wall_descend: {
    show: () => true,
    done: ({ now }) => now.depth >= WALL_DEEP,
  },
  wall_find_ornate: {
    show: ({ isDone }) => isDone('wall_descend'),
    done: ({ now }) => now.ornate.distance <= ORNATE_NEAR,
  },
  wall_sneak: {
    show: ({ now }) => now.ornate.distance < ORNATE_NEAR,
    done: ({ now: { ornate } }) => ornate.distance <= ORNATE_REACH && ['idle', 'lured'].includes(ornate.state ?? ''),
  },
  wall_turn_back: TURN_BACK,
  wall_stop: {
    show: ({ now, dive }) => dive.deepest > STOP_AFTER && now.depth <= STOP_START,
    done: ({ dive }) => dive.stopped >= STOP_SECONDS,
  },
  fjord_descend: {
    show: () => true,
    done: ({ now }) => now.depth >= FJORD_DEEP,
  },
  fjord_find_crab: {
    show: ({ isDone }) => isDone('fjord_descend'),
    done: ({ now }) => now.crabDistance <= CRAB_NEAR,
  },
  fjord_circle: {
    show: ({ now }) => now.crabDistance < CRAB_NEAR,
    done: ({ now, dive }) => dive.pinched || now.bag.some((item) => item.species === 'king_crab'),
  },
  fjord_turn_back: TURN_BACK,
}

/** Dừng rồi mới tới quay lên: đã lên tới 8 m thì việc cần nhắc là dừng. */
const URGENT = ['wall_stop', 'wall_turn_back', 'fjord_turn_back']

function remember(dive: Dive, now: Sense) {
  const time = performance.now() / 1000
  const passed = dive.lastTick === null ? 0 : time - dive.lastTick
  dive.lastTick = time
  dive.deepest = Math.max(dive.deepest, now.depth)
  const isDeepEnough = now.zone === 'zone_fjord' || now.depth >= TURN_BACK_DEPTH
  if (!now.atSurface && isDeepEnough && now.air <= TURN_BACK_AIR) dive.lowAir = true
  const isStopping = dive.deepest > STOP_AFTER && now.depth >= STOP_TOP && now.depth <= SHALLOW
  if (isStopping && passed <= MAX_TICK_SECONDS) dive.stopped += passed
}

/** Vùng sâu: mỗi bước nhắc một lần cả đời ván. Trả về hàm gọi mỗi nhịp khi không ở Bãi Rạn. */
export function createZoneTutorial() {
  let dive = freshDive()
  const speak = createVoice()
  /** Vịnh thử ở màn hình đầu không ghi vào ván, nên nhớ riêng cho lượt ấy */
  let trialDone: string[] = []

  onEvent((event) => {
    if (event.type === 'hurt') dive.pinched = true
  })

  const isDone = (id: string) => (isTrialBay() ? trialDone : getProgress().tutorialDone).includes(id)

  function finish(ids: string[]) {
    const fresh = ids.filter((id) => !isDone(id))
    if (fresh.length === 0) return
    if (isTrialBay()) trialDone = [...trialDone, ...fresh]
    else setProgress({ tutorialDone: [...getProgress().tutorialDone, ...fresh] })
  }

  /** Hết lượt: bước nào đã nhắc thì thôi, bước chưa gặp thì để lần sau */
  function endDive(phase: Phase) {
    if (DIVE_OVER.includes(phase)) finish([...dive.shown])
    if (phase === 'title') trialDone = []
    dive = freshDive()
  }

  function pickStep(moment: Moment, steps: TutorialStep[]) {
    const waiting = steps.filter(({ id }) => !isDone(id) && RULES[id].show(moment))
    const urgent = URGENT.flatMap((id) => waiting.find((step) => step.id === id) ?? [])
    return urgent[0] ?? waiting[0] ?? null
  }

  return (now: Sense, swimming: boolean) => {
    if (now.phase === 'title' || now.phase === 'blackout' || DIVE_OVER.includes(now.phase)) endDive(now.phase)
    if (!swimming) return show(null)
    remember(dive, now)
    if (getView().scene) return
    const moment = { now, dive, isDone }
    const steps = STEPS.filter((step) => step.zone === now.zone)
    finish(steps.filter(({ id }) => RULES[id].done(moment)).map(({ id }) => id))
    const step = pickStep(moment, steps)
    if (step) dive.shown.add(step.id)
    // Game đang nhắc giữ nút bắt thì câu này nhường chỗ
    show(getState().action ? null : step)
    // Vịnh thử chưa quen Erik nên chỉ hiện chữ
    if (!isTrialBay()) speak(step)
  }
}
