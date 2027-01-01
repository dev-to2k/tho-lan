import { play, type Mixer } from './mixer.ts'
import { tone } from './synth.ts'

const CLOUD_SECONDS = 4
const clouds = new WeakMap<Mixer, AudioBuffer>()

const between = (low: number, high: number) => low + Math.random() * (high - low)

/** Đám bong bóng: mỗi bọt là một sóng sin tắt dần, cao độ nhích lên; bọt to trầm hơn và ngân lâu hơn. */
function cloudBuffer(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * CLOUD_SECONDS, ctx.sampleRate)
  const sides = [buffer.getChannelData(0), buffer.getChannelData(1)]
  for (let bubble = 0; bubble < CLOUD_SECONDS * 50; bubble++) {
    const frequency = 300 * 5 ** Math.random()
    const decay = ctx.sampleRate * between(6, 11) / frequency
    const length = Math.floor(decay * 5)
    const start = Math.floor(Math.random() * (buffer.length - length))
    const loudness = between(0.1, 0.5) * Math.sqrt(300 / frequency)
    const pan = between(0.25, 0.75)
    const rise = between(0.1, 0.35) / length
    for (let i = 0; i < length; i++) {
      const phase = (2 * Math.PI * frequency * i * (1 + rise * i)) / ctx.sampleRate
      const sample = loudness * Math.min(1, i / 40) * Math.exp(-i / decay) * Math.sin(phase)
      sides[0][start + i] += sample * (1 - pan)
      sides[1][start + i] += sample * pan
    }
  }
  return buffer
}

/** Dựng một lần cho mỗi bộ trộn, các tiếng sau chỉ cắt đoạn ngẫu nhiên ra dùng. */
export function cloudOf(mixer: Mixer) {
  const cloud = clouds.get(mixer) ?? cloudBuffer(mixer.ctx)
  clouds.set(mixer, cloud)
  return cloud
}

interface Filter {
  type: BiquadFilterType
  from: number
  to?: number
  q?: number
  volume?: number
}

interface Flow {
  buffer: AudioBuffer
  /** độ to chia đều theo thời gian, bắt đầu và kết thúc bằng 0 */
  shape: number[]
  volume: number
  seconds: number
  delay?: number
  rate?: number
  /** các bộ lọc mắc song song, giống các khoang cộng hưởng */
  filters: Filter[]
}

/** Luồng hơi hoặc đám bọt: cắt một đoạn ngẫu nhiên, lọc, rồi nắn độ to theo `shape`. */
export function flow({ ctx, direct }: Mixer, { buffer, shape, volume, seconds, delay = 0, rate = 1, filters }: Flow) {
  const at = ctx.currentTime + delay
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.playbackRate.value = rate
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.gain.setValueCurveAtTime(shape.map((level) => level * volume), at, seconds)
  for (const { type, from, to = from, q = 0.7, volume: share = 1 } of filters) {
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const level = ctx.createGain()
    level.gain.value = share
    source.connect(filter).connect(level).connect(gain)
  }
  gain.connect(direct)
  source.start(at, Math.random() * buffer.duration)
  source.stop(at + seconds)
}

/** Hơi ra ùng ục: to nhỏ thất thường chừng chín nhịp mỗi giây, yếu dần về cuối. */
function gurgle(seconds: number) {
  const steps = Math.round(seconds * 18)
  const middle = Array.from({ length: steps }, (_, i) => (i % 2 ? between(0.15, 0.5) : between(0.7, 1)) * (1 - i / steps) ** 0.6)
  return [0, ...middle, 0]
}

/** Vài bọt lẻ, mỗi bọt một cao độ. */
export function looseBubbles({ ctx, direct }: Mixer, count: number, volume: number, from: number, spread: number) {
  for (let i = 0; i < count; i++) {
    const frequency = between(320, 1100)
    const delay = from + (spread * (i + Math.random() * 0.8)) / count
    const peak = volume * between(0.5, 1) * Math.sqrt(320 / frequency)
    tone(ctx, direct, { frequency, to: frequency * between(1.25, 1.6), peak, attack: 0.006, release: between(0.09, 0.16), delay })
  }
}

/** Hút hơi qua van: cạch, luồng khí khô rít trong ống kim loại, rồi van khép. */
function regulatorInhale(mixer: Mixer, delay: number) {
  const { noise } = mixer
  const seconds = between(1.1, 1.35)
  const pitch = between(0.94, 1.06)
  flow(mixer, { buffer: noise, shape: [0, 1, 0.25, 0.1, 0], volume: 0.5, seconds: 0.03, delay, filters: [{ type: 'bandpass', from: 2400 * pitch, q: 3 }] })
  flow(mixer, {
    buffer: noise,
    shape: [0, 0.75, 1, 0.9, 0.95, 0.85, 0.75, 0.5, 0.22, 0.07, 0],
    volume: 0.2,
    seconds,
    delay: delay + 0.03,
    filters: [
      { type: 'bandpass', from: 1100 * pitch, to: 1350 * pitch, q: 0.8, volume: 0.6 },
      { type: 'bandpass', from: 2300 * pitch, to: 2450 * pitch, q: 9, volume: 1.3 },
      { type: 'bandpass', from: 3900 * pitch, to: 4050 * pitch, q: 11, volume: 0.9 },
    ],
  })
  flow(mixer, { buffer: noise, shape: [0, 1, 0.2, 0], volume: 0.2, seconds: 0.03, delay: delay + seconds, filters: [{ type: 'bandpass', from: 1500 * pitch, q: 3 }] })
}

/** Tiếng thở có bình ở Vịnh Sương, còn ở rạn là nín thở nên chỉ nhả bọt. */
export function breathOut(mixer: Mixer, hasTank: boolean) {
  if (!hasTank) return looseBubbles(mixer, 7, 0.32, 0, between(0.5, 0.75))
  const seconds = between(1.7, 2)
  const shape = gurgle(seconds)
  flow(mixer, { buffer: mixer.noise, shape, volume: 0.45, seconds, filters: [{ type: 'lowpass', from: 420, to: 260 }] })
  flow(mixer, { buffer: cloudOf(mixer), shape, volume: 1.15, seconds, rate: between(0.8, 1), filters: [{ type: 'lowpass', from: 2600 }] })
  looseBubbles(mixer, 4, 0.15, seconds - 0.3, 0.5)
  // van hút hơi vào ngay sau khi thở ra, trước nhịp kế (nhịp game 4,2 giây)
  regulatorInhale(mixer, between(2.35, 2.5))
}

export function breathIn(mixer: Mixer) {
  regulatorInhale(mixer, 0)
}

export function enterWater(mixer: Mixer) {
  const { ctx, direct, noise } = mixer
  play(mixer, 'splash-in', { out: direct, volume: 0.45, rate: 0.85 })
  // thân người ép nước: một cú ụp trầm
  tone(ctx, direct, { frequency: 170, to: 60, peak: 0.35, attack: 0.02, release: 0.4 })
  flow(mixer, { buffer: noise, shape: [0, 1, 0.5, 0.25, 0.1, 0], volume: 0.5, seconds: 1.1, filters: [{ type: 'lowpass', from: 1800, to: 250 }] })
  // đám bọt sủi lên rồi tan, bọt nhỏ còn lại sau cùng
  const fade = [0, 0.7, 1, 0.8, 0.6, 0.42, 0.28, 0.17, 0.08, 0]
  flow(mixer, { buffer: cloudOf(mixer), shape: fade, volume: 1.2, seconds: 2.3, delay: 0.12, filters: [{ type: 'lowpass', from: 3500 }] })
  flow(mixer, { buffer: cloudOf(mixer), shape: fade, volume: 0.5, seconds: 2.5, delay: 0.2, rate: 2.2, filters: [{ type: 'highpass', from: 900 }] })
}

/** Hớp hơi bằng miệng: hơi gió qua ba khoang cộng hưởng của họng, lẫn chút rung thanh quản. */
function gasp(mixer: Mixer, delay: number, seconds: number, volume: number) {
  const { ctx, direct, noise } = mixer
  const shape = [0, 0.35, 0.8, 1, 0.9, 0.6, 0.2, 0]
  flow(mixer, {
    buffer: noise,
    shape,
    volume,
    seconds,
    delay,
    filters: [
      { type: 'bandpass', from: 620, to: 880, q: 5, volume: 1 },
      { type: 'bandpass', from: 1250, to: 1650, q: 7, volume: 0.9 },
      { type: 'bandpass', from: 2600, to: 2900, q: 8, volume: 0.6 },
    ],
  })
  tone(ctx, direct, { frequency: 260, to: 390, type: 'triangle', peak: volume * 0.06, attack: seconds * 0.4, release: seconds * 0.4, delay })
}

export function exitWater(mixer: Mixer) {
  play(mixer, 'splash-out', { out: mixer.direct, volume: 0.45 })
  // nước chảy khỏi người, nhỏ giọt dần
  flow(mixer, { buffer: mixer.noise, shape: [0, 1, 0.6, 0.35, 0.2, 0.1, 0], volume: 0.06, seconds: 1.6, filters: [{ type: 'bandpass', from: 3200, to: 1800 }] })
  flow(mixer, { buffer: cloudOf(mixer), shape: [0, 1, 0.7, 0.5, 0.3, 0.15, 0], volume: 0.3, seconds: 2.2, delay: 0.1, rate: 2, filters: [{ type: 'highpass', from: 800 }] })
  gasp(mixer, 0.45, 0.55, 0.66)
  gasp(mixer, 1.55, 0.7, 0.32)
}

export function blackout(mixer: Mixer) {
  const { ctx, direct } = mixer
  // tai ù dần: bọt chậm lại và tối đi
  flow(mixer, { buffer: cloudOf(mixer), shape: [0, 1, 0.9, 0.7, 0.5, 0.3, 0.12, 0], volume: 1, seconds: 3.6, rate: 0.55, filters: [{ type: 'lowpass', from: 1400, to: 160 }] })
  tone(ctx, direct, { frequency: 110, to: 48, peak: 0.19, attack: 0.5, release: 3.2 })
  tone(ctx, direct, { frequency: 220, to: 96, peak: 0.1, attack: 0.5, release: 2.6 })
}

/** Một tiếng thịch: thân trầm, cộng bồi âm 150-400 Hz để loa điện thoại còn nghe được. */
function thump({ ctx, direct }: Mixer, pitch: number, volume: number, delay: number) {
  tone(ctx, direct, { frequency: 75 * pitch, to: 48 * pitch, peak: volume * 0.8, attack: 0.012, release: 0.2, delay })
  tone(ctx, direct, { frequency: 210 * pitch, to: 150 * pitch, peak: volume, attack: 0.008, release: 0.15, delay })
  tone(ctx, direct, { frequency: 380 * pitch, to: 260 * pitch, peak: volume * 0.4, attack: 0.006, release: 0.08, delay })
}

/** Một nhịp tim: thịch trầm rồi thịch ngắn cao hơn. */
export function heartbeat(mixer: Mixer, isCritical: boolean) {
  const volume = isCritical ? 0.56 : 0.36
  thump(mixer, 1, volume, 0)
  thump(mixer, 1.2, volume * 0.6, isCritical ? 0.2 : 0.28)
}
