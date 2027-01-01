import data from './data/tutorial.json' with { type: 'json' }
import type { Phase } from '../game/types.ts'
import type { StoryGame, TutorialStep } from './types.ts'
import { breathingKit } from '../game/actions.ts'
import { bagWeight, SPECIES, UPGRADES } from '../game/balance.ts'
import { gearOffer, getCareer } from '../game/career/career.ts'
import { getDay } from '../game/day.ts'
import { GEAR } from '../game/career/rules.ts'
import { isCareer } from '../game/save.ts'
import { getState, onEvent, subscribe } from '../game/store.ts'
import { showToast } from '../ui/uiState.ts'
import { createVoice, isShoreStep, show } from './guide.ts'
import { getProgress, setProgress } from './progress.ts'
import { sense, type Sense } from './sense.ts'
import { getView } from './view.ts'
import { createZoneTutorial } from './zoneTutorial.ts'
import { t } from '../i18n/i18n.ts'

const STEPS: TutorialStep[] = data.steps
const LURE_RANGE = SPECIES.green_lobster.lureRangeM
const LOOK_ANGLE = Math.PI / 6
const SWIM_DISTANCE = 4
const SHELL_NEAR = 8
const LOBSTER_NEAR = 6
const LOW_AIR = 0.5
const LAST_CALL_SECONDS = 60
const LAST_CALL_SHARE = 0.25
const FAIL_HINT_TIMES = 2
/** Chờ dòng báo cân nặng và giá tắt rồi mới nhắc */
const AFTER_CATCH_SECONDS = 3.8

/** Lời nhắc cho lỗi mà game chưa tự nói */
const FAIL_HINTS = {
  tooSlow: failHint('LURED hết giờ'),
  broken: failHint('bắt khi tôm còn trong hang'),
}

type FailId = keyof typeof FAIL_HINTS

function failHint(when: string) {
  return data.failHints.find((item) => item.when === when)!.hint
}

/** Những việc một ảnh chụp không thấy được, phải nhớ qua nhiều nhịp. */
const freshFacts = () => ({
  /** vị trí và hướng nhìn lúc bắt đầu bơi, null là chưa có mốc */
  start: null as Sense | null,
  last: null as Sense | null,
  swum: 0,
  /** đã xuống nửa hơi trong lượt lặn này */
  lowAir: false,
  boarded: false,
  sold: false,
  skippedBuy: false,
  /** số món đang có lúc vừa lên bờ */
  gearAtShore: null as number | null,
  startedNewDay: false,
  /** giây còn lại của ca lúc bắt gãy râu */
  brokenAt: null as number | null,
  failShown: { tooSlow: 0, broken: 0 },
  speak: createVoice(),
})

type Facts = ReturnType<typeof freshFacts>

interface Moment {
  now: Sense
  facts: Facts
  isDone: (id: string) => boolean
}

interface Rule {
  show: (moment: Moment) => boolean
  done: (moment: Moment) => boolean
  /** Xét xong được cả khi đã rời mặt nước */
  ashore?: boolean
}

/** Bến tự ghi việc kế tiếp và phím bấm ở từng chỗ, nên chỉ cần dạy đi lúc mở màn. */
const WALK = data.shoreSteps.find(({ id }) => id === 'walk') as TutorialStep
const isLearningToWalk = () => getState().phase === 'shore' && getDay().carrying && getDay().near === null

const isSwimming = (phase: Phase) => phase === 'surface' || phase === 'diving'
const hasLobster = ({ bag }: Sense) => bag.some((item) => item.species === 'green_lobster')
const countShells = ({ bag }: Sense) => bag.filter((item) => item.species === 'top_shell').length
const countGear = () => (isCareer() ? getCareer().gear : getState().upgrades).length
const hasLure = () => breathingKit().hasLure
/** Ca của mấy ngày đầu chỉ 90 giây, nhắc ở phút cuối là quá sớm */
const lastCall = () => Math.min(LAST_CALL_SECONDS, breathingKit().shiftTimeSec * LAST_CALL_SHARE)

/** Kệ đồ nghề có món mua nổi */
function canBuyGear() {
  if (isCareer()) return GEAR.some(({ id }) => gearOffer(id).kind === 'ready')
  const { money, upgrades } = getState()
  return UPGRADES.some(({ id, gift, price }) => !gift && !upgrades.includes(id) && money >= price)
}

/** Không nhét thêm nổi một ổ ốc nhỏ nhất */
const isBagFull = ({ bag }: Sense) => bagWeight(bag) + SPECIES.top_shell.kgMin > getState().bagCapacityKg

function turned({ now, facts: { start } }: Moment) {
  return start ? Math.hypot(now.yaw - start.yaw, now.pitch - start.pitch) : 0
}

/** Điều kiện của từng bước, chép theo showWhen và doneWhen trong tutorial.json */
const RULES: Record<string, Rule> = {
  look: {
    show: () => true,
    done: (moment) => turned(moment) >= LOOK_ANGLE,
  },
  swim: {
    show: ({ isDone }) => isDone('look'),
    done: ({ facts }) => facts.swum >= SWIM_DISTANCE,
  },
  dive: {
    show: ({ now, isDone }) => isDone('swim') && now.depth < 1,
    done: ({ now }) => now.depth >= 2,
  },
  pickup: {
    show: ({ now }) => now.shellDistance <= SHELL_NEAR,
    done: ({ now }) => countShells(now) > 0,
  },
  breathe: {
    show: ({ facts }) => facts.lowAir,
    done: ({ now, facts }) => facts.lowAir && now.atSurface && now.air >= 1,
  },
  find_lobster: {
    show: ({ now, isDone }) => isDone('breathe') || countShells(now) >= 2,
    done: ({ now }) => now.lobster.distance <= LOBSTER_NEAR,
  },
  sneak: {
    show: ({ now }) => now.lobster.distance < LOBSTER_NEAR,
    done: ({ now: { lobster } }) => lobster.distance <= LURE_RANGE && ['idle', 'lured'].includes(lobster.state ?? ''),
  },
  lure: {
    show: ({ now: { lobster } }) => lobster.distance <= LURE_RANGE && lobster.state === 'idle',
    done: ({ now: { lobster } }) => lobster.pokes >= 2 || lobster.state === 'lured',
  },
  grab: {
    show: ({ now }) => now.lobster.state === 'lured',
    done: ({ now }) => now.bag.some((item) => item.species === 'green_lobster' && !item.damaged),
  },
  surface: {
    show: ({ now }) => hasLobster(now) || now.shiftLeft <= lastCall() || isBagFull(now),
    done: ({ facts }) => facts.boarded,
    ashore: true,
  },
  sell: {
    show: ({ now }) => now.bag.length > 0,
    done: ({ facts }) => facts.sold,
    ashore: true,
  },
  buy: {
    show: canBuyGear,
    done: ({ facts }) => facts.skippedBuy || (facts.gearAtShore !== null && countGear() > facts.gearAtShore),
    ashore: true,
  },
  next_day: {
    show: ({ isDone }) => isDone('sell'),
    done: ({ facts }) => facts.startedNewDay,
    ashore: true,
  },
}

// --- Ghi nhớ ---

/** Nhớ lại khi đổi màn: lên thuyền, rời thuyền, hết lượt lặn. */
function rememberMove(facts: Facts, from: Phase, to: Phase) {
  if (isSwimming(from) && ['market', 'shore', 'voyage'].includes(to)) facts.boarded = true
  if (to === 'market') facts.gearAtShore = countGear()
  if (from === 'market' && isSwimming(to)) {
    facts.startedNewDay = true
    facts.skippedBuy = canBuyGear()
  }
  if (isSwimming(to) || to === 'paused') return
  Object.assign(facts, { start: null, last: null, swum: 0, lowAir: false, brokenAt: null })
}

/** Nhớ lại từng nhịp khi đang bơi. Đo ngang để sóng nhấp nhô không tính là bơi. */
function rememberSwim(facts: Facts, now: Sense) {
  facts.start ??= now
  if (facts.last) facts.swum += Math.hypot(now.x - facts.last.x, now.z - facts.last.z)
  if (!now.atSurface && now.air <= LOW_AIR) facts.lowAir = true
}

// --- Hiện ra ---

function showFail(facts: Facts, id: FailId) {
  if (facts.failShown[id] >= FAIL_HINT_TIMES) return
  facts.failShown[id] += 1
  showToast(t(FAIL_HINTS[id]))
}

/** Chỉ nhắc lỗi bắt tôm tới khi bắt được một con lành. */
function checkFails({ now, facts, isDone }: Moment, before: Sense | null) {
  if (isDone('grab') || !hasLure()) return
  const wentHome = now.lobster.state === 'retreat' && before?.lobster.state !== 'retreat'
  if (wentHome && now.lobster.distance < LOBSTER_NEAR) showFail(facts, 'tooSlow')
  if (facts.brokenAt === null || facts.brokenAt - now.shiftLeft < AFTER_CATCH_SECONDS) return
  facts.brokenAt = null
  showFail(facts, 'broken')
}

/** Ghi các bước vừa xong, kể cả bước chưa tới lượt. */
function markDone(moment: Moment, swimming: boolean) {
  const finished = STEPS.filter(({ id }) => {
    const rule = RULES[id]
    return !moment.isDone(id) && (swimming || rule.ashore) && rule.done(moment)
  })
  if (finished.length === 0) return
  setProgress({ tutorialDone: [...getProgress().tutorialDone, ...finished.map(({ id }) => id)] })
}

/** Hết hơi thì phải thở đã, rồi tới giờ về thuyền, mọi việc khác để sau. */
const URGENT = ['breathe', 'surface']

/** Chưa có que thì chưa dạy bắt tôm. */
const forGear = (steps: TutorialStep[]) => (hasLure() ? steps : steps.filter(({ needs }) => needs !== 'tool_lure'))

function pickStep(moment: Moment, steps: TutorialStep[]) {
  const waiting = steps.filter(({ id }) => !moment.isDone(id) && RULES[id].show(moment))
  const urgent = URGENT.flatMap((id) => waiting.find((step) => step.id === id) ?? [])
  return urgent[0] ?? waiting[0] ?? null
}

/** Lội từ bãi thì không có thuyền để về, và ông Tư không ở cạnh mà gọi. Dựng sẵn để mỗi nhịp không sinh vật mới. */
const WADE_STEPS = STEPS.flatMap((step) =>
  (step.hintWade ? [{ ...step, hint: step.hintWade, hintTouch: step.hintWade, voice: step.voiceWade }] : []))

function forWading(step: TutorialStep | null) {
  const { active, plan } = getDay()
  if (!step || !active || plan.go !== 'wade') return step
  return WADE_STEPS.find(({ id }) => id === step.id) ?? step
}

const SEA_STEPS = STEPS.filter((step) => !isShoreStep(step))
const SHORE_STEPS = STEPS.filter(isShoreStep)
/** Ở bến đi lại được thì bán ở cân và ngủ ở nhà, màn chợ chỉ còn để mua */
const SHELF_STEPS = STEPS.filter(({ id }) => id === 'buy')

function stepsFor(phase: Phase, swimming: boolean) {
  if (swimming) return forGear(SEA_STEPS)
  if (phase !== 'market') return []
  return getDay().active ? SHELF_STEPS : SHORE_STEPS
}

/** Năm phút đầu: nhắc từng việc một, không khóa điều khiển. Gọi một lần sau khi game dựng xong. */
export function startTutorial(game: StoryGame) {
  let facts = freshFacts()
  const updateZone = createZoneTutorial()
  let phase = getState().phase
  let doneCount = getProgress().tutorialDone.length
  /** đàn cũ lúc vào lượt: engine còn đang rải con mới, vị trí người chơi vẫn là của lượt trước */
  let oldCreatures: StoryGame['world']['creatures'] | null = null

  const isDone = (id: string) => getProgress().tutorialDone.includes(id)

  function followPhase(to: Phase) {
    if (to === phase) return
    if (isSwimming(to) && phase !== 'paused' && !isSwimming(phase)) oldCreatures = game.world.creatures
    if (to === 'title') facts = freshFacts()
    rememberMove(facts, phase, to)
    phase = to
  }

  /** Người khác vừa xóa tiến độ để chơi ván mới */
  function followReset() {
    const count = getProgress().tutorialDone.length
    if (count < doneCount) facts = freshFacts()
    doneCount = count
  }

  function isReady() {
    if (oldCreatures !== game.world.creatures) oldCreatures = null
    return oldCreatures === null
  }

  function update() {
    const now = sense(game)
    followReset()
    followPhase(now.phase)
    const isMenu = now.phase === 'title' || now.phase === 'loading'
    const swimming = isSwimming(now.phase) && isReady()
    if (isMenu || now.zone !== 'zone_reef') updateZone(now, swimming)
    if (isMenu || now.zone !== 'zone_reef') return
    const before = facts.last
    if (swimming) {
      rememberSwim(facts, now)
      facts.last = now
    }
    if (getView().scene) return
    const moment = { now, facts, isDone }
    markDone(moment, swimming)
    doneCount = getProgress().tutorialDone.length
    if (swimming) checkFails(moment, before)
    const step = isLearningToWalk() ? WALK : forWading(pickStep(moment, stepsFor(now.phase, swimming)))
    show(step)
    facts.speak(step)
  }

  subscribe(update)
  onEvent((event) => {
    if (event.type === 'caught' && event.item.damaged) facts.brokenAt = getState().shiftLeft
    if (event.type !== 'sold') return
    facts.sold = true
    update()
  })
  update()
}
