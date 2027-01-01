import tutorial from './data/tutorial.json' with { type: 'json' }
import type { GameEvent, GameState } from '../game/types.ts'
import type { Line, Scene, StoryGame } from './types.ts'
import { isPlaying, pause, resume } from '../game/actions.ts'
import { LOW_OXYGEN } from '../game/balance.ts'
import { isTrialBay } from '../game/save.ts'
import { getState, onEvent, subscribe } from '../game/store.ts'
import { requestLook } from '../input/input.ts'
import { startCareerStory } from './career.ts'
import { getProgress, loadProgress, resetProgress, setProgress } from './progress.ts'
import { barkFor, byPriority, chapterNumber, dayScene, findScene, linesFor, MAIN_PRIORITY, sceneFor } from './script.ts'
import { startIdleTalk } from './idle.ts'
import { isAshore, isAshorePhase } from './place.ts'
import { startTutorial } from './tutorial.ts'
import { getView, interrupt, say, setView } from './view.ts'

const SCENES_PER_VISIT = 2
const SPOOKED_COOLDOWN_MS = 25_000
/** Cảnh chờ tới sáng hôm sau, mọi cảnh khác trong hàng phát ở bờ. */
const MORNING_TRIGGERS = ['zone_first_enter', 'contract_start', 'ending']
/** Người chơi lên từ trước khi có cốt truyện thì coi như đã xem. */
const OPENING_SCENES = ['open_scale', 'open_boat', 'open_job', 'open_tu', 'zone_reef_intro', 'ch0_enter']
const OPENING_AT_SEA = ['open_job', 'open_tu']
/** Bắt được con tôm đầu là xong ba việc mở đầu, từ đó mới có cảnh đầu ngày */
const FIRST_JOBS_END = 'catch_green_lobster'

let last: GameState = getState()
let scenesThisVisit = 0
let pausedByScene = false
/** Lần ngất lặp lại, chờ lượt lặn sau mới nhắc */
let owesBlackoutBark = false
let spookedAt = -Infinity
let greetedDay = 0
/** Đang ở trên bờ, tạm dừng thì vẫn là chỗ cũ */
let wasAshore = false

/** Lời chào của một vùng chỉ phát vào hôm ra đúng vùng đó. */
const isInOtherZone = ({ trigger, target }: Scene) => trigger === 'zone_first_enter' && target !== getState().zone
const isInWater = () => isPlaying() && !isAshore()
const isMorningScene = (scene: Scene) => MORNING_TRIGGERS.includes(scene.trigger)

// --- Cảnh chiếm màn hình ---

function markSeen(id: string) {
  const { seen, queue } = getProgress()
  setProgress({ seen: [...new Set([...seen, id])], queue: queue.filter((queued) => queued !== id) })
}

function openScene(scene: Scene) {
  markSeen(scene.id)
  if (isAshore()) scenesThisVisit++
  const { phase } = getState()
  setView({ scene: { ...scene, lines: linesFor(scene, getProgress().chapter) }, lineIndex: 0 })
  pause()
  pausedByScene = getState().phase !== phase
}

/** Chờ hết lượt cập nhật hiện tại, để engine kịp thấy phase mới trước khi bị dừng. */
function openSoon(pick: () => Scene | null) {
  queueMicrotask(() => {
    if (getView().scene) return
    const scene = pick()
    if (scene) openScene(scene)
  })
}

/** Rời màn chính hay sang ngày: ở mặt nước, hoặc ở bến khi đã có bến */
const openNow = (scene: Scene | null) => openSoon(() => (isPlaying() || isAshore() ? scene : null))

function queuedScenes() {
  const scenes = getProgress().queue.flatMap((id) => findScene(id) ?? [])
  return scenes.sort(byPriority)
}

/** Hết lượt của chuyến này thì chỉ còn cảnh đáp lại việc người chơi vừa làm. */
const INSTANT_TRIGGERS = ['first_buy', 'opening', 'job_offer', 'job_done', 'dinner', 'activity']
/** Thuyền của cha hạ thủy ngay lúc góp đủ */
const isInstant = ({ id, trigger }: Scene) => INSTANT_TRIGGERS.includes(trigger) || id === 'ch1_enter'

function nextShoreScene() {
  if (!isAshore()) return null
  const waiting = queuedScenes().filter((scene) => !isMorningScene(scene))
  if (scenesThisVisit < SCENES_PER_VISIT) return waiting[0] ?? null
  return waiting.find(isInstant) ?? null
}

/** Cảnh kết nhường mạch chính, còn lại cảnh đang chờ đi trước cảnh đầu ngày. */
function morningScene() {
  const { chapter, seen, queue } = getProgress()
  const isSettled = [...seen, ...queue].includes(FIRST_JOBS_END)
  const today = isSettled ? dayScene(chapter, seen) : null
  const hasMainStory = today !== null && today.priority >= MAIN_PRIORITY
  const waiting = queuedScenes().filter((scene) => isMorningScene(scene) && !isInOtherZone(scene))
  return waiting.find((scene) => scene.trigger !== 'ending' || !hasMainStory) ?? today
}

/** Chưa có bến thì các cảnh mở màn phát nối nhau trên mặt nước. */
const nextOpening = () => (isInWater() ? (queuedScenes().find(({ trigger }) => trigger === 'opening') ?? null) : null)

export function advanceLine() {
  const { scene, lineIndex } = getView()
  if (!scene) return
  if (lineIndex + 1 < scene.lines.length) setView({ lineIndex: lineIndex + 1 })
  else skipScene()
}

export function skipScene() {
  if (!getView().scene) return
  setView({ scene: null, lineIndex: 0 })
  if (pausedByScene) {
    pausedByScene = false
    resume()
    void requestLook()
  }
  openSoon(isAshore() ? nextShoreScene : nextOpening)
}

// --- Phụ đề ---

/** Một câu ngắn. Ở bờ câu mới thay câu cũ, vì bấm nhanh hơn đọc. */
export function sayBark(situation: string, target: string | null = null) {
  const line = barkFor(situation, target, getProgress())
  if (!line) return
  if (isAshore()) interrupt([line])
  else say([line])
}

function subtitleScene(trigger: string, target: string | null, show: (lines: Line[]) => void) {
  const scene = sceneFor(trigger, target, getProgress().seen)
  if (!scene) return
  markSeen(scene.id)
  show(scene.lines)
}

function sayLowAir() {
  const { phase, oxygen, oxygenMax } = getState()
  if (phase === 'diving' && oxygen / oxygenMax <= LOW_OXYGEN) subtitleScene('low_air_first', null, interrupt)
}

function sayReefIntro() {
  if (isInWater() && getProgress().tutorialDone.includes('swim')) subtitleScene('zone_first_enter', 'zone_reef', say)
}

/** Mỗi ngày một câu lúc chìm xuống, nhường cho ai đang nói. */
function sayDiveBark() {
  const { phase, day, zone } = getState()
  if (phase !== 'diving' || day === greetedDay) return
  greetedDay = day
  if (day > 1 && !owesBlackoutBark && getView().subtitles.length === 0) sayBark('dive_start', zone)
}

function sayBlackoutBark() {
  if (!owesBlackoutBark || getState().phase !== 'diving') return
  owesBlackoutBark = false
  sayBark('blackout_repeat')
}

function saySpooked() {
  const now = Date.now()
  if (getView().subtitles.length > 0 || now - spookedAt < SPOOKED_COOLDOWN_MS) return
  spookedAt = now
  sayBark('spooked_by_speed')
}

// --- Báo sự kiện ---

export function enterChapter(chapter: string) {
  if (chapterNumber(chapter) > chapterNumber(getProgress().chapter)) setProgress({ chapter })
}

/** Ghi nhận một sự kiện. Cảnh vào hàng chờ tới lúc được phát, không có cảnh thì nói câu ngắn nếu có. */
export function signal(trigger: string, target: string | null) {
  if (isTrialBay()) return
  if (trigger === 'voyage') return subtitleScene(trigger, target, say)
  if (trigger === 'low_air_first') return subtitleScene(trigger, target, interrupt)
  if (trigger === 'zone_first_enter' && target === 'zone_reef') return subtitleScene(trigger, target, say)
  if (trigger === 'chapter_enter' && target) enterChapter(target)
  const { seen, queue } = getProgress()
  const scene = sceneFor(trigger, target, seen)
  if (!scene) return sayBark(trigger, target)
  if (!queue.includes(scene.id)) setProgress({ queue: [...queue, scene.id] })
  openSoon(nextShoreScene)
}

function onGameEvent(event: GameEvent) {
  if (isTrialBay()) return
  if (event.type === 'caught') signal('first_catch', event.item.species)
  if (event.type === 'hurt') signal('crab_pinched', null)
  // engine chưa có mã lý do, chỉ phân biệt được qua câu báo
  if (event.type === 'escaped' && event.reason.startsWith('Bơi nhanh')) saySpooked()
}

// --- Theo dõi phase ---

function clearStage() {
  pausedByScene = false
  owesBlackoutBark = false
  spookedAt = -Infinity
  greetedDay = 0
  setView({ scene: null, lineIndex: 0, subtitles: [], hint: null, coach: null })
}

function isNewGame() {
  const { day, totalEarned, bag } = getState()
  return day === 1 && totalEarned === 0 && bag.length === 0
}

function skipOpening() {
  resetProgress()
  setProgress({ seen: OPENING_SCENES, tutorialDone: tutorial.steps.map((step) => step.id) })
}

function leaveTitle() {
  if (getState().phase !== 'market' && isNewGame()) {
    resetProgress()
    if (isInWater()) setProgress({ queue: OPENING_AT_SEA })
    return openNow(sceneFor('game_start', null, []))
  }
  if (!loadProgress() && getState().totalEarned > 0) skipOpening()
}

function comeAshore(afterBlackout: boolean) {
  scenesThisVisit = 0
  // câu dặn dưới nước lên bờ thì hết đúng lúc
  setView({ subtitles: [] })
  const { seen } = getProgress()
  if (afterBlackout) {
    owesBlackoutBark = sceneFor('blackout', null, seen) === null
    signal('blackout', null)
  }
  // ở bến thì chờ đi tới cân, nói ở bãi lúc chị Ngân còn đứng xa thì kỳ
  if (getState().bag.length > 0 && getState().phase !== 'shore') signal('chapter_enter', 'ch0')
  openSoon(nextShoreScene)
}

function startDay() {
  setView({ subtitles: [] })
  const scene = morningScene()
  if (scene) return openNow(scene)
  if (!owesBlackoutBark) sayBark('day_start_generic')
}

/** Mua một món có khi được tặng thêm món khác. */
function announceUpgrades(before: GameState, state: GameState) {
  const added = state.upgrades.filter((id) => !before.upgrades.includes(id))
  added.forEach((id) => signal('first_buy', id))
}

function followPlace(before: GameState, { phase, day }: GameState) {
  if (phase === 'paused') return
  const cameFrom = { shore: wasAshore, title: before.phase === 'title', blackout: before.phase === 'blackout' }
  wasAshore = isAshorePhase(phase)
  if (phase === 'title' || phase === 'loading') return
  if (cameFrom.title) leaveTitle()
  if (cameFrom.title && phase !== 'market') return
  if (wasAshore && !cameFrom.shore) comeAshore(cameFrom.blackout)
  if (cameFrom.shore && day > before.day) startDay()
  // đóng bảng trên bến: cảnh của món vừa mua chờ tới lúc này
  if (phase === 'shore' && before.phase === 'paused') openSoon(nextShoreScene)
}

function followGame() {
  const before = last
  const state = getState()
  last = state
  if (state.phase === 'title' && before.phase !== 'title') clearStage()
  if (isTrialBay()) return
  followPlace(before, state)
  if (before.phase === 'market' && state.phase === 'market') announceUpgrades(before, state)
  sayReefIntro()
  sayLowAir()
  sayDiveBark()
  sayBlackoutBark()
}

/** Nút ở màn chính xin khóa trỏ ngay sau khi vào ván, trỏ có thể bị khóa khi cảnh đã mở. */
function freePointer() {
  if (getView().scene && document.pointerLockElement) document.exitPointerLock()
}

/** Gọi một lần, sau khi engine đã dựng xong và đăng ký theo dõi store. */
export function startStory(game: StoryGame) {
  loadProgress()
  last = getState()
  subscribe(followGame)
  onEvent(onGameEvent)
  if (typeof document !== 'undefined') document.addEventListener('pointerlockchange', freePointer)
  startCareerStory()
  startIdleTalk()
  startTutorial(game)
}
