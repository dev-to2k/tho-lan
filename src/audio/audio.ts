import { breathingKit } from '../game/actions.ts'
import { CRITICAL_OXYGEN, LOW_OXYGEN } from '../game/balance.ts'
import { getDay } from '../game/day.ts'
import { isCareer } from '../game/save.ts'
import { getState, onEvent, subscribe } from '../game/store.ts'
import type { GameEvent, Phase } from '../game/types.ts'
import { getView } from '../story/view.ts'
import { startAmbience } from './ambience.ts'
import { blackout, breathIn, breathOut, enterWater, exitWater, heartbeat } from './breath.ts'
import { followCareer } from './career.ts'
import { alarmed, caught, escaped, hurt, poke, rattle, sold, upgraded } from './catch.ts'
import { createMixer, loadSamples, MASTER_VOLUME, type Mixer } from './mixer.ts'
import { startMusic, type Opening } from './music.ts'
import { onDayEvent, openingOf, placeOf } from './today.ts'

/** Con vật căng tới mức này thì bắt đầu lách cách */
const RATTLE_FROM = 0.25

let ctx: AudioContext | null = null
let mixer: Mixer | null = null
let ambience: ReturnType<typeof startAmbience> | null = null
let music: ReturnType<typeof startMusic> | null = null
let isUnderwater = false
/** phase gần nhất không tính lúc dừng */
let lastPhase: Phase = 'loading'
let opening: Opening | null = null
let nextBeat = 0
let nextRattle = 0

function onGameEvent(event: GameEvent) {
  if (!mixer) return
  switch (event.type) {
    case 'breath':
      return event.phase === 'in' ? breathIn(mixer) : breathOut(mixer, breathingKit().hasTank)
    case 'enterWater':
      setUnderwater(true)
      return enterWater(mixer)
    case 'exitWater':
      setUnderwater(false)
      return exitWater(mixer)
    case 'poke':
      return poke(mixer)
    case 'alarmed':
      return alarmed(mixer)
    case 'escaped':
      return escaped(mixer, event.species)
    case 'caught':
      return caught(mixer, event.item.species)
    case 'hurt':
      return hurt(mixer)
    case 'blackout':
      return blackout(mixer)
    case 'sold':
      return sold(mixer, event.amount)
    case 'upgraded':
      // bản đầy đủ đã có tiếng mua riêng từng món ở career.ts
      return isCareer() ? undefined : upgraded(mixer)
    case 'titleShown':
      music?.playTitle()
  }
  onDayEvent(mixer, event)
}

/** Tim đập nhanh dần khi sắp cạn hơi. */
function followOxygen(now: number) {
  const { oxygen, oxygenMax, phase } = getState()
  const ratio = oxygen / oxygenMax
  if (!mixer || phase !== 'diving' || ratio > LOW_OXYGEN || now < nextBeat) return
  const isCritical = ratio <= CRITICAL_OXYGEN
  nextBeat = now + (isCritical ? 0.75 : 1.2)
  heartbeat(mixer, isCritical)
}

/** Con đang nhắm càng cảnh giác thì lách cách càng dồn. */
function followAlert(now: number) {
  const { alert, phase } = getState()
  if (!mixer || phase !== 'diving' || alert === null || alert < RATTLE_FROM || now < nextRattle) return
  nextRattle = now + 1 - alert * 0.75 + Math.random() * 0.1
  rattle(mixer, alert)
}

function setUnderwater(under: boolean) {
  const { depth, zone } = getState()
  isUnderwater = under
  ambience?.setDepth(under ? depth : null, zone)
}

function followOpening() {
  const next = openingOf(lastPhase)
  if (next !== opening) music?.playOpening(next)
  opening = next
}

function followState() {
  if (!ctx || !mixer) return
  const { phase, muted } = getState()
  // thoại và bảng trên bến cũng dừng game bằng phase 'paused' nhưng tiếng nước và nhạc vẫn phải còn
  const isStopped = phase === 'paused' && !getView().scene && !getDay().panel
  const shouldRun = !isStopped && !document.hidden
  if (shouldRun && ctx.state !== 'running') void ctx.resume()
  if (!shouldRun && ctx.state === 'running') void ctx.suspend()
  mixer.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.05)
  if (phase !== 'paused') lastPhase = phase
  const place = placeOf(lastPhase)
  if (phase === 'diving') setUnderwater(true)
  else if (place !== 'sea' || (isUnderwater && phase !== 'blackout' && phase !== 'paused')) setUnderwater(false)
  ambience?.setPlace(place)
  music?.setMood(getState(), place)
  followOpening()
  followOxygen(ctx.currentTime)
  followAlert(ctx.currentTime)
}

/** Gọi trong một thao tác bấm của người chơi, gọi lại nhiều lần cũng được. */
export function initAudio() {
  if (ctx) return
  const context = new AudioContext()
  const built = createMixer(context)
  ctx = context
  mixer = built
  void context.resume()
  music = startMusic(built)
  void loadSamples(built).then(() => {
    ambience = startAmbience(built)
    setUnderwater(isUnderwater)
    ambience.setPlace(placeOf(lastPhase))
  })
  onEvent(onGameEvent)
  followCareer(built)
  subscribe(followState)
  document.addEventListener('visibilitychange', followState)
  followState()
}
