import type { ZoneId } from '../game/types.ts'
import type { Mixer } from './mixer.ts'

/** Các lớp trầm và trung không cần tần số cao, dựng thưa mẫu cho nhẹ máy. */
const LOW_RATE = 11025
/** Đoạn đầu và đuôi vòng lặp hoà vào nhau dài chừng này giây */
const SEAM = 0.6

const between = (min: number, max: number) => min + Math.random() * (max - min)
/** 1 khi nông hơn `from`, giảm đều về 0 khi sâu hơn `to` */
const fall = (depth: number, from: number, to: number) => Math.min(1, Math.max(0, (to - depth) / (to - from)))

/** Lọc thẳng trên mảng mẫu, chỉ dùng lúc dựng. */
function sift(data: Float32Array, rate: number, kind: 'low' | 'band', frequency: number, q = 0.7) {
  const g = Math.tan((Math.PI * frequency) / rate)
  const a = 1 / (1 + g * (g + 1 / q))
  const out = new Float32Array(data.length)
  let s1 = 0
  let s2 = 0
  for (let i = 0; i < data.length; i++) {
    const band = a * (s1 + g * (data[i] - s2))
    const low = s2 + g * band
    s1 = 2 * band - s1
    s2 = 2 * low - s2
    out[i] = kind === 'low' ? low : band / q
  }
  return out
}

function addTo(target: Float32Array, source: Float32Array, amount: number) {
  for (let i = 0; i < target.length; i++) target[i] += source[i] * amount
}

/** Hoà đuôi vào đầu để vòng lặp không có mối nối, trả về mảng ngắn đi một đoạn SEAM. */
function seamless(data: Float32Array, rate: number) {
  const fade = Math.floor(SEAM * rate)
  const length = data.length - fade
  const out = data.slice(0, length)
  for (let i = 0; i < fade; i++) {
    const angle = ((i / fade) * Math.PI) / 2
    out[i] = data[i] * Math.sin(angle) + data[length + i] * Math.cos(angle)
  }
  return out
}

/** Dồn lên lắng xuống không đều, khép kín đúng một vòng lặp. */
function swell(data: Float32Array, amount: number, cycles: number[]) {
  const waves = cycles.map((cycle) => ({ cycle, phase: Math.random() * Math.PI * 2 }))
  let gain = 1
  for (let i = 0; i < data.length; i++) {
    // nhịp dồn rất chậm nên tính lại mỗi 8 mẫu là đủ mịn
    if (i % 8 === 0) {
      const turn = (i / data.length) * Math.PI * 2
      let sum = 0
      for (const { cycle, phase } of waves) sum += Math.sin(turn * cycle + phase)
      gain = 1 + (amount * sum) / waves.length
    }
    data[i] *= gain
  }
}

/** Đưa về độ to (RMS) cho trước để các lớp trộn theo số gain. */
function level(data: Float32Array, rms: number) {
  let sum = 0
  for (const sample of data) sum += sample * sample
  const scale = rms / Math.sqrt(sum / data.length)
  for (let i = 0; i < data.length; i++) data[i] *= scale
  return data
}

function toBuffer(ctx: BaseAudioContext, rate: number, ...channels: Float32Array[]) {
  const buffer = ctx.createBuffer(channels.length, channels[0].length, rate)
  channels.forEach((data, channel) => buffer.getChannelData(channel).set(data))
  return buffer
}

function whiteNoise(seconds: number) {
  const data = new Float32Array(Math.floor((seconds + SEAM) * LOW_RATE))
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return data
}

interface Water {
  seconds: number
  /** các dải [tần số, Q, độ to] */
  bands: [number, number, number][]
  sway: number
  cycles: number[]
  rms?: number
}

/** Nhiễu trắng qua vài dải lọc, thành một vòng lặp liền. */
function waterBuffer(ctx: BaseAudioContext, { seconds, bands, sway, cycles, rms = 0.1 }: Water) {
  const white = whiteNoise(seconds)
  const mix = new Float32Array(white.length)
  for (const [frequency, q, amount] of bands) addTo(mix, sift(white, LOW_RATE, 'band', frequency, q), amount)
  const data = seamless(mix, LOW_RATE)
  swell(data, sway, cycles)
  return toBuffer(ctx, LOW_RATE, level(data, rms))
}

function rumbleBuffer(ctx: BaseAudioContext, seconds: number) {
  const data = seamless(sift(sift(whiteNoise(seconds), LOW_RATE, 'low', 130), LOW_RATE, 'low', 160), LOW_RATE)
  swell(data, 0.2, [1, 2, 3])
  return toBuffer(ctx, LOW_RATE, level(data, 0.1))
}

/** Nước vỗ mạn gỗ: tiếng "bộp" rỗng của thuyền kèm chút nước toé, từng cụm một. */
function hullBuffer(ctx: BaseAudioContext, seconds: number) {
  const rate = LOW_RATE * 2
  const data = new Float32Array(Math.floor(seconds * rate))
  const lap = (start: number, loudness: number) => {
    const wood = between(170, 300)
    const length = Math.floor(0.45 * rate)
    let splash = 0
    for (let i = 0; i < length; i++) {
      const t = i / rate
      const attack = Math.min(1, t / 0.012)
      const turn = 2 * Math.PI * wood * t
      const knock = (Math.sin(turn) + 0.5 * Math.sin(turn * 2.3)) * Math.exp(-t / 0.05)
      splash += 0.25 * (Math.random() * 2 - 1 - splash)
      // trừ dần về 0 ở cuối để không bị cắt ngang
      const sample = (knock + splash * 1.6 * Math.exp(-t / 0.1)) * attack * (1 - i / length)
      data[(start + i) % data.length] += sample * loudness
    }
  }
  for (let at = between(0.2, 1); at < seconds; at += between(1.1, 2.6)) {
    const loudness = between(0.35, 1)
    const count = 1 + Math.floor(Math.random() * 3)
    for (let i = 0; i < count; i++) lap(Math.floor((at + i * between(0.16, 0.3)) * rate), loudness * 0.6 ** i)
  }
  // theo đỉnh chứ không theo RMS: các cú vỗ thưa, trùng ngọn sóng dễ vọt quá to
  const peak = data.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
  return toBuffer(ctx, rate, data.map((sample) => (sample * 0.14) / peak))
}

/** Tôm gõ mõ: mỗi tiếng tách chỉ dài vài phần nghìn giây. */
function snapBuffer(ctx: BaseAudioContext, seconds: number, perSecond: number, loudest: number) {
  const rate = ctx.sampleRate
  const data = new Float32Array(Math.floor(seconds * rate))
  for (let snap = 0; snap < seconds * perSecond; snap++) {
    const start = Math.floor(Math.random() * data.length)
    const loudness = 0.05 + loudest * Math.random() ** 4
    const decay = between(0.0003, 0.0013) * rate
    const turn = (2 * Math.PI * between(2200, 5500)) / rate
    for (let i = 0; i < decay * 7; i++) {
      const sample = Math.sin(turn * i) * 0.7 + (Math.random() - 0.5) * 0.6
      data[(start + i) % data.length] += sample * loudness * Math.exp(-i / decay)
    }
  }
  return toBuffer(ctx, rate, data)
}

/** Băng, đá cọ nhau ở xa: những cú trượt giật gõ vào ba tần số rỗng, rồi vọng lại. */
function creakBuffer(ctx: BaseAudioContext) {
  const length = 6 * LOW_RATE
  const slips = new Float32Array(length)
  const seconds = between(0.9, 1.8)
  const from = between(28, 50)
  const to = from * between(1.3, 2)
  for (let t = 0.05; t < seconds; t += between(0.75, 1.25) / (from + (to - from) * (t / seconds))) {
    slips[Math.floor(t * LOW_RATE)] = Math.sin((Math.PI * t) / seconds) ** 2 * between(0.5, 1)
  }
  const mix = new Float32Array(length)
  const hollow = between(210, 290)
  for (const [ratio, amount] of [[1, 1], [1.63, 0.8], [2.71, 0.4]]) {
    addTo(mix, sift(slips, LOW_RATE, 'band', hollow * ratio, 22), amount)
  }
  for (const delay of [0.19, 0.31, 0.43]) {
    const gap = Math.floor(delay * LOW_RATE)
    for (let i = gap; i < length; i++) mix[i] += mix[i - gap] * 0.34
  }
  for (let i = 0; i < LOW_RATE; i++) mix[length - 1 - i] *= i / LOW_RATE
  return toBuffer(ctx, LOW_RATE, level(mix, 0.05))
}

/** Miệng hang trong vách: bịt một đầu nên chỉ ngân các bội lẻ, lẫn nước lùa chậm. */
const caveBuffer = (ctx: BaseAudioContext) =>
  waterBuffer(ctx, { seconds: 11.9, bands: [[260, 0.7, 0.6], [124, 10, 1], [372, 10, 1], [620, 10, 0.55]], sway: 0.45, cycles: [1, 2, 3], rms: 0.08 })

/** Dòng nước trườn dọc vách đá, từng đợt dồn qua. */
const currentBuffer = (ctx: BaseAudioContext) =>
  waterBuffer(ctx, { seconds: 8.3, bands: [[560, 0.8, 0.6], [900, 0.9, 1]], sway: 0.85, cycles: [1, 2, 3], rms: 0.06 })

/** Nước lăn tăn trong cảng, thỉnh thoảng phao gỗ cụng nhau. */
function harbourBuffer(ctx: BaseAudioContext, seconds: number) {
  const white = whiteNoise(seconds)
  const mix = sift(white, LOW_RATE, 'band', 480, 0.8)
  addTo(mix, sift(white, LOW_RATE, 'band', 1300, 0.9), 0.5)
  const data = seamless(mix, LOW_RATE)
  swell(data, 0.85, [5, 8, 13])
  level(data, 0.022)
  const knock = (start: number, loudness: number) => {
    const wood = between(210, 330)
    for (let i = 0; i < 0.3 * LOW_RATE; i++) {
      const t = i / LOW_RATE
      const turn = 2 * Math.PI * wood * t
      const ring = Math.sin(turn) + 0.6 * Math.sin(turn * 1.72) + 0.3 * Math.sin(turn * 2.9)
      data[(start + i) % data.length] += ring * loudness * Math.min(1, t / 0.002) * Math.exp(-t / 0.035)
    }
  }
  for (let at = between(0.3, 1.5); at < seconds - 0.5; at += between(1.6, 4)) {
    const loudness = between(0.02, 0.055)
    knock(Math.floor(at * LOW_RATE), loudness)
    if (Math.random() < 0.6) knock(Math.floor((at + between(0.13, 0.28)) * LOW_RATE), loudness * 0.6)
  }
  return toBuffer(ctx, LOW_RATE, data)
}

/** Máy dầu nhỏ nổ chậm ở xa, khoảng 7 nhịp mỗi giây, nhịp mạnh nhịp nhẹ. */
function engineBuffer(ctx: BaseAudioContext, seconds: number) {
  const raw = new Float32Array(Math.floor(seconds * LOW_RATE))
  const body = new Float32Array(Math.floor(0.13 * LOW_RATE))
  const fade = new Float32Array(body.length)
  for (let i = 0; i < body.length; i++) {
    const t = i / LOW_RATE
    const turn = 2 * Math.PI * 92 * t
    body[i] = Math.sin(turn) + 0.7 * Math.sin(turn * 2.1) + 0.55 * Math.sin(turn * 3.9) + 0.35 * Math.sin(turn * 6.2)
    fade[i] = Math.min(1, t / 0.004) * Math.exp(-t / 0.028) * (1 - i / body.length)
  }
  const strokes = Math.round(seconds * 7)
  for (let stroke = 0; stroke < strokes; stroke++) {
    const start = Math.floor(((stroke + between(0, 0.1)) / strokes) * raw.length)
    const loudness = (stroke % 2 === 0 ? 1 : 0.7) * between(0.8, 1.1)
    let puff = 0
    for (let i = 0; i < body.length; i++) {
      puff += 0.3 * (Math.random() * 2 - 1 - puff)
      raw[(start + i) % raw.length] += (body[i] + puff * 1.5) * loudness * fade[i]
    }
  }
  return toBuffer(ctx, LOW_RATE, level(raw, 0.022))
}

/** Người nói rì rầm phía xa: giọng rung qua hai khoang miệng, không ra lời. */
function crowdBuffer(ctx: BaseAudioContext, seconds: number) {
  const open = new Float32Array(Math.floor(seconds * LOW_RATE))
  const closed = new Float32Array(open.length)
  for (let voice = 0; voice < 5; voice++) {
    const pitch = between(105, 230)
    for (let at = between(0, 1); at < seconds - 0.5; at += between(0.14, 0.28)) {
      if (Math.random() < 0.15) at += between(0.5, 1.6)
      const length = Math.floor(between(0.12, 0.26) * LOW_RATE)
      const start = Math.floor(at * LOW_RATE)
      const target = Math.random() < 0.5 ? open : closed
      const tune = pitch * between(0.88, 1.15)
      for (let i = 0; i < length && start + i < open.length; i++) {
        const buzz = 1 - 2 * (((i * tune) / LOW_RATE) % 1)
        target[start + i] += (buzz + (Math.random() - 0.5) * 0.5) * Math.sin((Math.PI * i) / length) ** 2
      }
    }
  }
  const data = sift(open, LOW_RATE, 'band', 680, 4)
  addTo(data, sift(open, LOW_RATE, 'band', 1250, 6), 0.5)
  addTo(data, sift(closed, LOW_RATE, 'band', 420, 4), 1)
  addTo(data, sift(closed, LOW_RATE, 'band', 1850, 7), 0.35)
  return toBuffer(ctx, LOW_RATE, level(data, 0.009))
}

/** Hải âu ở xa: vài tiếng "kia" vút lên rồi rơi xuống, có vọng. */
function gullBuffer(ctx: BaseAudioContext) {
  const data = new Float32Array(3.4 * LOW_RATE)
  const calls = 2 + Math.floor(Math.random() * 3)
  for (let call = 0; call < calls; call++) {
    const start = Math.floor((0.05 + call * between(0.38, 0.46)) * LOW_RATE)
    const length = Math.floor(between(0.24, 0.34) * LOW_RATE)
    const top = between(1150, 1350)
    let turn = 0
    for (let i = 0; i < length; i++) {
      const part = i / length
      turn += (2 * Math.PI * top * (0.68 + 0.32 * Math.sin(Math.PI * part ** 0.6))) / LOW_RATE
      const voice = Math.sin(turn) + 0.5 * Math.sin(turn * 2) + 0.25 * Math.sin(turn * 3)
      data[start + i] += voice * Math.sin(Math.PI * part) * 0.8 ** call
    }
  }
  const gap = Math.floor(0.27 * LOW_RATE)
  for (let i = gap; i < data.length; i++) data[i] += data[i - gap] * 0.3
  return toBuffer(ctx, LOW_RATE, level(data, 0.012))
}

/** Một nguồn lặp mãi, bắt đầu ở chỗ ngẫu nhiên. */
function keepLooping(ctx: BaseAudioContext, buffer: AudioBuffer, out: AudioNode) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(out)
  source.start(0, Math.random() * buffer.duration)
}

function layer(ctx: BaseAudioContext, buffer: AudioBuffer, out: AudioNode) {
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(out)
  keepLooping(ctx, buffer, gain)
  return gain
}

/** Sóng, gió và nước vỗ mạn thuyền. Độ dài các vòng lệch nhau để không nghe ra chu kỳ. */
function startSurface({ ctx, surface, samples }: Mixer) {
  const wind = waterBuffer(ctx, { seconds: 11.3, bands: [[380, 0.6, 1], [900, 0.8, 0.35]], sway: 0.7, cycles: [1, 2, 3], rms: 0.014 })
  keepLooping(ctx, wind, surface)
  keepLooping(ctx, hullBuffer(ctx, 11.9), surface)
  const waves = samples.surface
  if (!waves) return
  const channels = Array.from({ length: waves.numberOfChannels }, (_, channel) => seamless(waves.getChannelData(channel), waves.sampleRate))
  keepLooping(ctx, toBuffer(ctx, waves.sampleRate, ...channels), surface)
}

/** Nền dưới nước. Lớp nước dải trung để loa điện thoại vẫn phát ra được. */
function startDeep({ ctx, deep }: Mixer) {
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 900
  tone.connect(deep)

  // màu nước sáng tối rất chậm, lệch hẳn với độ dài vòng lặp
  const drift = ctx.createOscillator()
  const driftDepth = ctx.createGain()
  drift.frequency.value = 0.061
  driftDepth.gain.value = 350
  drift.connect(driftDepth).connect(tone.detune)
  drift.start()

  const water = waterBuffer(ctx, { seconds: 11.7, bands: [[330, 0.8, 1], [620, 0.9, 0.9], [1100, 0.8, 0.5]], sway: 0.3, cycles: [1, 2, 3] })
  const fjord = waterBuffer(ctx, { seconds: 10.3, bands: [[196, 14, 1], [293, 18, 0.9], [441, 22, 0.6]], sway: 0.35, cycles: [1, 2, 3] })
  return {
    tone,
    water: layer(ctx, water, tone),
    rumble: layer(ctx, rumbleBuffer(ctx, 9.1), deep),
    nearSnaps: layer(ctx, snapBuffer(ctx, 11.1, 34, 0.9), deep),
    farSnaps: layer(ctx, snapBuffer(ctx, 7.9, 9, 0.45), deep),
    fjord: layer(ctx, fjord, deep),
  }
}

interface Rare {
  buffers: AudioBuffer[]
  out: AudioNode
  /** giây chờ tiếng đầu tiên */
  first: number
  /** quãng nghỉ ngắn nhất và dài nhất, giây */
  rest: [number, number]
  isHeard: () => boolean
}

/** Tiếng hiếm ở xa. Tiếng đầu hẹn sẵn lúc khởi động, sau đó thưa và ngẫu nhiên. */
function startRare(ctx: BaseAudioContext, { buffers, out, first, rest, isHeard }: Rare) {
  const sound = (delay: number) => {
    const source = ctx.createBufferSource()
    source.buffer = buffers[Math.floor(Math.random() * buffers.length)]
    source.playbackRate.value = between(0.75, 1.15)
    source.connect(out)
    source.start(ctx.currentTime + delay)
  }
  const wait = () => {
    setTimeout(() => {
      if (ctx.state === 'running' && isHeard()) sound(0)
      wait()
    }, between(...rest) * 1000)
  }
  sound(first)
  wait()
}

/** Vách Hòn Mây, chỉ dựng khi ghé lần đầu. */
function startWall(ctx: BaseAudioContext, out: AudioNode) {
  const wall = layer(ctx, caveBuffer(ctx), out)
  keepLooping(ctx, currentBuffer(ctx), wall)
  return wall
}

/** Bến cá, chỉ dựng khi ghé lần đầu. */
function startDock({ ctx, world }: Mixer, isHeard: () => boolean) {
  const dock = layer(ctx, harbourBuffer(ctx, 11.6), world)
  keepLooping(ctx, engineBuffer(ctx, 8.7), dock)
  keepLooping(ctx, crowdBuffer(ctx, 10.9), dock)
  startRare(ctx, { buffers: [gullBuffer(ctx), gullBuffer(ctx)], out: dock, first: 4, rest: [12, 35], isHeard })
  return dock
}

/** Độ to từng lớp dưới nước ở một độ sâu, riêng cho mỗi vùng. */
interface Blend {
  tone: number
  water: number
  rumble: number
  nearSnaps: number
  farSnaps: number
  fjord: number
  wall: number
}

const BLENDS: Record<ZoneId, (depth: number) => Blend> = {
  zone_reef: (depth) => ({
    tone: 480 + 900 * fall(depth, 1, 14),
    water: 0.68,
    rumble: 0.75 - 0.5 * fall(depth, 1, 14),
    nearSnaps: 0.85 * fall(depth, 2, 13),
    farSnaps: 0.2 + 0.45 * fall(depth, 5, 25),
    fjord: 0,
    wall: 0,
  }),
  zone_wall: (depth) => ({
    tone: 620 + 900 * fall(depth, 4, 24),
    water: 0.2,
    rumble: 0.75 - 0.55 * fall(depth, 15, 26),
    nearSnaps: 0,
    farSnaps: 0.1 + 0.7 * fall(depth, 8, 26),
    fjord: 0,
    wall: 0.8,
  }),
  zone_fjord: (depth) => ({
    tone: 560 + 900 * fall(depth, 1, 14),
    water: 0.45,
    rumble: 0.55 - 0.5 * fall(depth, 1, 14),
    nearSnaps: 0,
    farSnaps: 0,
    fjord: 0.5,
    wall: 0,
  }),
}

/** Gọi sau khi đã nạp xong các file tiếng. */
export function startAmbience(mixer: Mixer) {
  const { ctx, filter, surface, deep } = mixer
  startSurface(mixer)
  const { tone, water, rumble, nearSnaps, farSnaps, fjord } = startDeep(mixer)
  let wall: GainNode | null = null
  let dock: GainNode | null = null
  let inFjord = false
  let isAshore = false
  startRare(ctx, { buffers: [creakBuffer(ctx), creakBuffer(ctx), creakBuffer(ctx)], out: fjord, first: 5, rest: [14, 38], isHeard: () => inFjord })

  /** Độ sâu (mét) khi đầu ở dưới nước, null khi trên mặt. Gọi khoảng 10 lần mỗi giây. */
  const setDepth = (depth: number | null, zone: ZoneId) => {
    const now = ctx.currentTime
    inFjord = zone === 'zone_fjord' && depth !== null
    filter.frequency.setTargetAtTime(depth === null ? 18000 : Math.max(260, 900 - depth * 35), now, 0.04)
    deep.gain.setTargetAtTime(depth === null ? 0 : 0.42, now, 0.1)
    if (depth === null) {
      // vào bến thì sóng ngoài khơi lùi xa, chậm hơn lúc ngoi lên
      surface.gain.setTargetAtTime(isAshore ? 0.28 : 0.8, now, isAshore ? 0.6 : 0.15)
      return
    }

    surface.gain.setTargetAtTime(0.03 + 0.32 * fall(depth, 0, 12), now, 0.06)
    if (zone === 'zone_wall') wall ??= startWall(ctx, tone)
    const blend = BLENDS[zone](depth)
    tone.frequency.setTargetAtTime(blend.tone, now, 0.3)
    water.gain.setTargetAtTime(blend.water, now, 0.3)
    rumble.gain.setTargetAtTime(blend.rumble, now, 0.3)
    nearSnaps.gain.setTargetAtTime(blend.nearSnaps, now, 0.3)
    farSnaps.gain.setTargetAtTime(blend.farSnaps, now, 0.3)
    fjord.gain.setTargetAtTime(blend.fjord, now, 0.3)
    wall?.gain.setTargetAtTime(blend.wall, now, 0.3)
  }

  /** Đang ở bến cá hay không. Gọi dồn dập cũng được, chỉ làm gì khi có thay đổi. */
  const setAshore = (ashore: boolean) => {
    if (ashore === isAshore) return
    isAshore = ashore
    dock ??= startDock(mixer, () => isAshore)
    dock.gain.setTargetAtTime(ashore ? 1 : 0, ctx.currentTime, 0.6)
  }
  return { setDepth, setAshore }
}
