import { CRITICAL_OXYGEN, LOW_OXYGEN } from '../game/balance.ts'
import { getState, onEvent, subscribe } from '../game/store.ts'
import type { GameEvent } from '../game/types.ts'
import { startMusic } from './music.ts'
import { crackleBuffer, envelope, hiss, noiseBuffer, tone } from './synth.ts'

const SAMPLES = ['surface', 'bubbles', 'bubble', 'splash-in', 'splash-out', 'heartbeat', 'coin'] as const
type SampleName = (typeof SAMPLES)[number]

const MASTER_VOLUME = 0.9

let ctx: AudioContext | null = null
let engine: ReturnType<typeof build> | null = null
const samples: Partial<Record<SampleName, AudioBuffer>> = {}
let lastBeat = 0
let isUnderwater = false

/** Trộn tiếng: world đi qua lọc trầm khi ở dưới nước, direct là tiếng trong mặt nạ và giao diện. */
function build(context: AudioContext) {
  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 8
  master.connect(limiter).connect(context.destination)

  const bus = (volume: number, target: AudioNode = master) => {
    const gain = context.createGain()
    gain.gain.value = volume
    gain.connect(target)
    return gain
  }
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 18000
  filter.connect(master)

  return {
    master,
    filter,
    world: bus(1, filter),
    direct: bus(1),
    surface: bus(0, filter),
    deep: bus(0),
    music: bus(0.5),
    noise: noiseBuffer(context, 4),
  }
}

async function loadSample(context: AudioContext, name: SampleName) {
  try {
    const response = await fetch(`./assets/audio/${name}.mp3`)
    samples[name] = await context.decodeAudioData(await response.arrayBuffer())
  } catch {
    // Thiếu một tiếng thì game vẫn chạy.
  }
}

interface PlayOptions {
  out: AudioNode
  volume: number
  rate?: number
  /** chỉ phát một đoạn ngẫu nhiên dài chừng này giây */
  seconds?: number
}

function play(name: SampleName, { out, volume, rate = 1, seconds }: PlayOptions) {
  const buffer = samples[name]
  if (!ctx || !buffer) return
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = rate
  const length = seconds ?? buffer.duration / rate
  const offset = seconds ? Math.random() * Math.max(0, buffer.duration - seconds * rate) : 0
  const gain = seconds ? envelope(ctx, volume, length * 0.15, length * 0.85) : ctx.createGain()
  if (!seconds) gain.gain.value = volume
  source.connect(gain).connect(out)
  source.start(0, offset, length * rate)
}

function loop(context: AudioContext, buffer: AudioBuffer, out: AudioNode) {
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(out)
  source.start()
}

/** Nền dưới sâu: nước ầm trầm và rạn san hô lách tách. */
function startDeep(context: AudioContext, { deep, noise }: NonNullable<typeof engine>) {
  const rumble = context.createBiquadFilter()
  rumble.type = 'lowpass'
  rumble.frequency.value = 150
  const rumbleGain = context.createGain()
  rumbleGain.gain.value = 0.55
  rumble.connect(rumbleGain).connect(deep)
  loop(context, noise, rumble)

  // sóng trên đầu dồn qua rất chậm
  const swell = context.createOscillator()
  const swellDepth = context.createGain()
  swell.frequency.value = 0.09
  swellDepth.gain.value = 0.25
  swell.connect(swellDepth).connect(rumbleGain.gain)
  swell.start()

  const crackle = context.createBiquadFilter()
  crackle.type = 'bandpass'
  crackle.frequency.value = 3800
  crackle.Q.value = 0.6
  const crackleGain = context.createGain()
  crackleGain.gain.value = 0.22
  crackle.connect(crackleGain).connect(deep)
  loop(context, crackleBuffer(context), crackle)
}

function startWind(context: AudioContext, { surface, noise }: NonNullable<typeof engine>) {
  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 420
  filter.Q.value = 0.5
  const gain = context.createGain()
  gain.gain.value = 0.05
  filter.connect(gain).connect(surface)
  loop(context, noise, filter)
}

// --- Phản ứng theo game ---

/** Tiếng thở có bình ở Vịnh Sương, còn ở rạn là nín thở nên chỉ nhả bọt. */
function breath(phase: 'in' | 'out') {
  if (!ctx || !engine) return
  const { direct, noise } = engine
  const hasTank = getState().zone === 'zone_fjord'
  const inhale = { noise, from: 900, to: 2300, q: 1.800, peak: 0.4, attack: 0.25, release: 1.100 }
  if (phase === 'in') return hiss(ctx, direct, inhale)
  play('bubbles', { out: direct, volume: hasTank ? 1 : 0.9, rate: hasTank ? 0.75 : 1, seconds: hasTank ? 2.200 : 1 })
  if (!hasTank) return
  hiss(ctx, direct, { noise, from: 420, to: 190, q: 0.8, peak: 0.5, attack: 0.15, release: 1.700 })
  // van hút hơi vào ngay sau khi thở ra, trước nhịp kế
  const context = ctx
  setTimeout(() => context.state === 'running' && hiss(context, direct, inhale), 2400)
}

function gaspForAir() {
  if (!ctx || !engine) return
  const { direct, noise } = engine
  hiss(ctx, direct, { noise, from: 700, to: 1700, q: 1.200, peak: 0.28, attack: 0.3, release: 0.6 })
}

function clicks(context: AudioContext, out: AudioNode, count: number, frequency: number, peak: number) {
  for (let i = 0; i < count; i++) {
    const delay = i * 0.055 + Math.random() * 0.02
    tone(context, out, { frequency, to: frequency * 0.6, type: 'square', peak, attack: 0.002, release: 0.025, delay })
  }
}

function onGameEvent(event: GameEvent) {
  if (!ctx || !engine) return
  const { direct, world, noise } = engine
  switch (event.type) {
    case 'breath':
      return breath(event.phase)
    case 'enterWater':
      setUnderwater(getState().depth)
      play('splash-in', { out: direct, volume: 0.5, rate: 0.85 })
      return play('bubbles', { out: direct, volume: 1, seconds: 1.800 })
    case 'exitWater':
      setUnderwater(null)
      play('splash-out', { out: direct, volume: 0.45 })
      return gaspForAir()
    case 'poke':
      return tone(ctx, direct, { frequency: 260, to: 90, type: 'triangle', peak: 0.3, attack: 0.004, release: 0.11 })
    case 'alarmed':
      return clicks(ctx, direct, 7, 1900, 0.05)
    case 'escaped':
      play('bubbles', { out: direct, volume: 0.8, rate: 1.400, seconds: 0.7 })
      return hiss(ctx, direct, { noise, from: 300, to: 1400, q: 0.9, peak: 0.25, attack: 0.03, release: 0.35 })
    case 'caught':
      play('bubble', { out: direct, volume: 0.45 })
      tone(ctx, direct, { frequency: 523, peak: 0.07, attack: 0.01, release: 0.5, delay: 0.1 })
      return tone(ctx, direct, { frequency: 784, peak: 0.07, attack: 0.01, release: 0.9, delay: 0.22 })
    case 'hurt':
      clicks(ctx, direct, 2, 700, 0.16)
      return tone(ctx, direct, { frequency: 130, to: 45, peak: 0.6, attack: 0.005, release: 0.35 })
    case 'blackout':
      play('bubbles', { out: direct, volume: 1, rate: 0.5, seconds: 3.500 })
      return tone(ctx, direct, { frequency: 110, to: 32, peak: 0.5, attack: 0.1, release: 3 })
    case 'sold':
      play('coin', { out: world, volume: 0.5 })
      return play('coin', { out: world, volume: 0.3, rate: 1.250 })
    case 'upgraded':
      return [392, 523, 587, 784].forEach((frequency, i) =>
        tone(engine!.direct.context, direct, { frequency, type: 'triangle', peak: 0.1, attack: 0.01, release: 0.9, delay: i * 0.11 }),
      )
  }
}

/** Tim đập nhanh dần khi sắp cạn hơi. */
function heartbeat() {
  if (!ctx || !engine) return
  const { oxygen, oxygenMax, phase } = getState()
  const ratio = oxygen / oxygenMax
  if (phase !== 'diving' || ratio > LOW_OXYGEN) return
  const isCritical = ratio <= CRITICAL_OXYGEN
  const gap = isCritical ? 0.75 : 1.200
  if (ctx.currentTime - lastBeat < gap) return
  lastBeat = ctx.currentTime
  play('heartbeat', { out: engine.direct, volume: isCritical ? 0.95 : 0.55, rate: isCritical ? 1.500 : 1.150 })
}

/** Độ sâu (mét) khi đầu ở dưới nước, null khi trên mặt. Càng sâu tiếng càng đục. */
export function setUnderwater(depth: number | null) {
  if (!ctx || !engine) return
  isUnderwater = depth !== null
  const now = ctx.currentTime
  const cutoff = depth === null ? 18000 : Math.max(260, 900 - depth * 35)
  engine.filter.frequency.setTargetAtTime(cutoff, now, 0.08)
  engine.surface.gain.setTargetAtTime(isUnderwater ? 0.35 : 0.8, now, 0.15)
  engine.deep.gain.setTargetAtTime(isUnderwater ? 0.7 : 0, now, 0.2)
}

function followState() {
  if (!ctx || !engine) return
  const { phase, muted, depth } = getState()
  const shouldRun = phase !== 'paused' && !document.hidden
  if (shouldRun && ctx.state === 'suspended') void ctx.resume()
  if (!shouldRun && ctx.state === 'running') void ctx.suspend()
  engine.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.05)
  if (phase === 'diving') setUnderwater(depth)
  else if (isUnderwater && phase !== 'blackout' && phase !== 'paused') setUnderwater(null)
  heartbeat()
}

/** Gọi trong một thao tác bấm của người chơi, gọi lại nhiều lần cũng được. */
export function initAudio() {
  if (ctx) return
  const context = new AudioContext()
  const built = build(context)
  ctx = context
  engine = built
  void context.resume()
  startDeep(context, built)
  startWind(context, built)
  startMusic(context, built.music)
  void Promise.all(SAMPLES.map((name) => loadSample(context, name))).then(() => {
    if (samples.surface) loop(context, samples.surface, built.surface)
  })
  onEvent(onGameEvent)
  subscribe(followState)
  document.addEventListener('visibilitychange', followState)
  followState()
  if (!isUnderwater) setUnderwater(null)
}
