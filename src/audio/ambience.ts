import type { ZoneId } from '../game/types.ts'
import type { Mixer } from './mixer.ts'

/** Các lớp trầm và trung không cần tần số cao, dựng thưa mẫu cho nhẹ máy. */
const LOW_RATE = 11025
/** Đủ cho dế, chim, lửa, mà vẫn nhẹ bằng nửa mẫu thật */
const HIGH_RATE = LOW_RATE * 2
/** Đoạn đầu và đuôi vòng lặp hoà vào nhau dài chừng này giây */
const SEAM = 0.6

const between = (min: number, max: number) => min + Math.random() * (max - min)
/** 1 khi nông hơn `from`, giảm đều về 0 khi sâu hơn `to` */
const fall = (depth: number, from: number, to: number) => Math.min(1, Math.max(0, (to - depth) / (to - from)))

/** Nơi người chơi đang đứng khi không ở dưới nước. 'sea' là ngoài khơi, không có nền bờ. */
export type Place = 'sea' | 'dawn' | 'dusk' | 'market' | 'voyage' | 'home'

/** Sóng ngoài khơi còn nghe được chừng nào ở mỗi nơi */
const OPEN_SEA: Record<Place, number> = { sea: 0.8, dawn: 0.1, dusk: 0.2, market: 0.28, voyage: 0.25, home: 0 }

/** Đổi nền: sau chừng 1,2 giây là xong gần hết */
const FADE = 0.4
/** Nền cũ tắt hẳn sau chừng này giây, lúc đó đã nhỏ không nghe được nữa */
const FADE_OUT = 4

/** Tắt một nguồn, `at` là thời điểm tắt hẳn. */
type Stop = (at: number) => void

const stopAll = (stops: Stop[], at: number) => stops.splice(0).forEach((stop) => stop(at))

/** Dựng ở lần gọi đầu, các lần sau dùng lại. */
function once<T>(make: () => T) {
  let made: T | undefined
  return () => (made ??= make())
}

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
function hullBuffer(ctx: BaseAudioContext, seconds: number, loudest: number) {
  const rate = HIGH_RATE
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
  return toBuffer(ctx, rate, data.map((sample) => (sample * loudest) / peak))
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

interface Creak {
  /** dài cả phần vọng, giây */
  total: number
  seconds: [number, number]
  /** số cú trượt giật mỗi giây */
  slip: [number, number]
  hollow: [number, number]
  echo: number
  rms: number
}

/** Băng, đá cọ nhau ở xa */
const ICE: Creak = { total: 6, seconds: [0.9, 1.8], slip: [28, 50], hollow: [210, 290], echo: 0.34, rms: 0.05 }
/** Mái chèo, dây neo kéo căng trên cọc gỗ */
const WOOD: Creak = { total: 2, seconds: [0.4, 0.8], slip: [55, 95], hollow: [330, 480], echo: 0.1, rms: 0.01 }

/** Cọt kẹt: những cú trượt giật gõ vào ba tần số rỗng, rồi vọng lại. */
function creakBuffer(ctx: BaseAudioContext, { total, seconds: lasting, slip, hollow: range, echo, rms }: Creak) {
  const length = total * LOW_RATE
  const slips = new Float32Array(length)
  const seconds = between(...lasting)
  const from = between(...slip)
  const to = from * between(1.3, 2)
  for (let t = 0.05; t < seconds; t += between(0.75, 1.25) / (from + (to - from) * (t / seconds))) {
    slips[Math.floor(t * LOW_RATE)] = Math.sin((Math.PI * t) / seconds) ** 2 * between(0.5, 1)
  }
  const mix = new Float32Array(length)
  const hollow = between(...range)
  for (const [ratio, amount] of [[1, 1], [1.63, 0.8], [2.71, 0.4]]) {
    addTo(mix, sift(slips, LOW_RATE, 'band', hollow * ratio, 22), amount)
  }
  for (const delay of [0.19, 0.31, 0.43]) {
    const gap = Math.floor(delay * LOW_RATE)
    for (let i = gap; i < length; i++) mix[i] += mix[i - gap] * echo
  }
  for (let i = 0; i < LOW_RATE; i++) mix[length - 1 - i] *= i / LOW_RATE
  return toBuffer(ctx, LOW_RATE, level(mix, rms))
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

interface Engine {
  seconds: number
  /** số nhịp nổ mỗi giây */
  pace: number
  body: number
  /** độ dài một tiếng nổ, giây */
  ring: number
  puff: number
  rms: number
}

/** Máy dầu nhỏ nổ cầm chừng ở xa */
const IDLE: Engine = { seconds: 8.7, pace: 7, body: 92, ring: 0.028, puff: 1.5, rms: 0.022 }
/** Máy ghe một xi lanh ngay sau lưng, chạy đều tay ga */
const CRUISE: Engine = { seconds: 9.2, pace: 9.5, body: 118, ring: 0.02, puff: 3.2, rms: 0.033 }

/** Máy một xi lanh, nhịp mạnh nhịp nhẹ. */
function engineBuffer(ctx: BaseAudioContext, { seconds, pace, body: pitch, ring, puff: breath, rms }: Engine) {
  const raw = new Float32Array(Math.floor(seconds * LOW_RATE))
  const body = new Float32Array(Math.floor(0.13 * LOW_RATE))
  const fade = new Float32Array(body.length)
  for (let i = 0; i < body.length; i++) {
    const t = i / LOW_RATE
    const turn = 2 * Math.PI * pitch * t
    body[i] = Math.sin(turn) + 0.7 * Math.sin(turn * 2.1) + 0.55 * Math.sin(turn * 3.9) + 0.35 * Math.sin(turn * 6.2)
    fade[i] = Math.min(1, t / 0.004) * Math.exp(-t / ring) * (1 - i / body.length)
  }
  const strokes = Math.round(seconds * pace)
  for (let stroke = 0; stroke < strokes; stroke++) {
    const start = Math.floor(((stroke + between(0, 0.1)) / strokes) * raw.length)
    const loudness = (stroke % 2 === 0 ? 1 : 0.7) * between(0.8, 1.1)
    let puff = 0
    for (let i = 0; i < body.length; i++) {
      puff += 0.3 * (Math.random() * 2 - 1 - puff)
      raw[(start + i) % raw.length] += (body[i] + puff * breath) * loudness * fade[i]
    }
  }
  return toBuffer(ctx, LOW_RATE, level(raw, rms))
}

/** Người nói rì rầm phía xa: giọng rung qua hai khoang miệng, không ra lời. */
function crowdBuffer(ctx: BaseAudioContext, seconds: number, voices: number, rms: number) {
  const open = new Float32Array(Math.floor(seconds * LOW_RATE))
  const closed = new Float32Array(open.length)
  for (let voice = 0; voice < voices; voice++) {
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
  return toBuffer(ctx, LOW_RATE, level(data, rms))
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

/** Dế: mỗi con một giọng, một nhịp riêng, mỗi tiếng "rích" là ba bốn cú rung ngắn. */
function cricketBuffer(ctx: BaseAudioContext, seconds: number, crickets: number, rms: number) {
  const data = new Float32Array(Math.floor(seconds * HIGH_RATE))
  for (let cricket = 0; cricket < crickets; cricket++) {
    const turn = (2 * Math.PI * between(3500, 4500)) / HIGH_RATE
    const loudness = between(0.3, 1)
    const pulses = 3 + (cricket % 2)
    const length = Math.floor(between(0.016, 0.022) * HIGH_RATE)
    const chirps = Math.round(seconds * between(1.2, 2.3))
    for (let chirp = 0; chirp < chirps; chirp++) {
      // lâu lâu nín một nhịp
      if (Math.random() < 0.12) continue
      const start = Math.floor(((chirp + between(0, 0.12)) / chirps) * data.length)
      for (let pulse = 0; pulse < pulses; pulse++) {
        const from = start + Math.floor(pulse * length * 1.9)
        const swelling = loudness * (0.5 + (0.5 * pulse) / pulses)
        for (let i = 0; i < length; i++) data[(from + i) % data.length] += Math.sin(turn * i) * Math.sin((Math.PI * i) / length) ** 2 * swelling
      }
    }
  }
  return toBuffer(ctx, HIGH_RATE, level(data, rms))
}

/** Bếp lửa: than thở phì phò rất nhỏ, củi nổ tí tách từng chùm. */
function fireBuffer(ctx: BaseAudioContext, seconds: number) {
  const data = new Float32Array(Math.floor(seconds * HIGH_RATE))
  for (let at = between(0, 0.5); at < seconds; at += between(0.15, 1.3)) {
    const count = 1 + Math.floor(Math.random() * 4)
    for (let tick = 0; tick < count; tick++) {
      const start = Math.floor((at + tick * between(0.02, 0.09)) * HIGH_RATE)
      const loudness = 0.02 + 0.12 * Math.random() ** 3
      const decay = between(0.0008, 0.004) * HIGH_RATE
      const turn = (2 * Math.PI * between(700, 2600)) / HIGH_RATE
      for (let i = 0; i < decay * 7; i++) {
        const sample = Math.sin(turn * i) + (Math.random() - 0.5) * 0.8
        data[(start + i) % data.length] += sample * loudness * Math.min(1, i / 6) * Math.exp(-i / decay)
      }
    }
  }
  return toBuffer(ctx, HIGH_RATE, data)
}

interface Note {
  at: number
  seconds: number
  from: number
  to: number
  level: number
}

interface Song {
  notes: Note[]
  /** độ to các hoạ âm, từ âm gốc lên */
  voice: number[]
  /** rung mỗi giây, 0 là giọng trơn */
  rattle?: number
  /** độ to tiếng vọng xa */
  echo?: number
  rms: number
}

/** Con vật kêu: các nốt trượt từ `from` tới `to`. */
function songBuffer(ctx: BaseAudioContext, { notes, voice, rattle = 0, echo = 0, rms }: Song) {
  const end = Math.max(...notes.map(({ at, seconds }) => at + seconds))
  const data = new Float32Array(Math.floor((end + (echo > 0 ? 1.2 : 0.1)) * HIGH_RATE))
  for (const { at, seconds, from, to, level: loudness } of notes) {
    const start = Math.floor(at * HIGH_RATE)
    const length = Math.floor(seconds * HIGH_RATE)
    let turn = 0
    for (let i = 0; i < length; i++) {
      const part = i / length
      turn += (2 * Math.PI * (from + (to - from) * part)) / HIGH_RATE
      const shake = rattle === 0 ? 1 : Math.sin((Math.PI * rattle * i) / HIGH_RATE) ** 2
      const shape = Math.min(1, part / 0.12, (1 - part) / 0.25) * shake * loudness
      for (let n = 0; n < voice.length; n++) data[start + i] += Math.sin(turn * (n + 1)) * voice[n] * shape
    }
  }
  const gap = Math.floor(0.23 * HIGH_RATE)
  for (let i = gap; i < data.length; i++) data[i] += data[i - gap] * echo
  // tắt dần phần vọng còn sót ở cuối
  const fade = Math.floor(0.08 * HIGH_RATE)
  for (let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade
  return toBuffer(ctx, HIGH_RATE, level(data, rms))
}

/** Gà gáy xa: "ò ó o o", nốt cuối ngân dài rồi trĩu xuống. */
function roosterBuffer(ctx: BaseAudioContext) {
  const pitch = between(0.92, 1.1)
  const notes = [
    { at: 0.02, seconds: 0.17, from: 470, to: 560, level: 0.6 },
    { at: 0.24, seconds: 0.15, from: 640, to: 720, level: 0.8 },
    { at: 0.43, seconds: 0.24, from: 760, to: 860, level: 1 },
    { at: 0.68, seconds: 0.85, from: 850, to: 560, level: 0.9 },
  ].map((note) => ({ ...note, from: note.from * pitch, to: note.to * pitch }))
  return songBuffer(ctx, { notes, voice: [0.6, 1, 0.55, 0.3], echo: 0.28, rms: 0.011 })
}

/** Nhái: một tràng "oạc oạc" ngắn, giọng rè. */
function frogBuffer(ctx: BaseAudioContext) {
  const pitch = between(430, 720)
  const notes = Array.from({ length: 2 + Math.floor(Math.random() * 4) }, (_, i) => (
    { at: 0.02 + i * 0.31, seconds: between(0.13, 0.18), from: pitch, to: pitch * 1.12, level: between(0.7, 1) }
  ))
  return songBuffer(ctx, { notes, voice: [1, 0.7, 0.35], rattle: between(48, 70), echo: 0.12, rms: 0.009 })
}

/** Chim sẻ về tổ: ríu rít vài tiếng cao và ngắn. */
function birdBuffer(ctx: BaseAudioContext) {
  let at = 0.02
  const notes = Array.from({ length: 4 + Math.floor(Math.random() * 5) }, () => {
    at += between(0.09, 0.24)
    const from = between(2500, 3400)
    return { at, seconds: between(0.05, 0.09), from, to: from * between(0.78, 1.25), level: between(0.4, 1) }
  })
  return songBuffer(ctx, { notes, voice: [1, 0.15], echo: 0.15, rms: 0.008 })
}

/** Một nguồn lặp tới khi bị tắt, bắt đầu ở chỗ ngẫu nhiên. */
function keepLooping(ctx: BaseAudioContext, buffer: AudioBuffer, out: AudioNode, stops: Stop[]) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(out)
  source.start(0, Math.random() * buffer.duration)
  stops.push((at) => source.stop(at))
}

function layer(ctx: BaseAudioContext, buffer: AudioBuffer, out: AudioNode, stops: Stop[]) {
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(out)
  keepLooping(ctx, buffer, gain, stops)
  return gain
}

/** Sóng, gió và nước vỗ mạn thuyền. Độ dài các vòng lệch nhau để không nghe ra chu kỳ. */
function surfaceBuffers({ ctx, samples }: Mixer) {
  const wind = waterBuffer(ctx, { seconds: 11.3, bands: [[380, 0.6, 1], [900, 0.8, 0.35]], sway: 0.7, cycles: [1, 2, 3], rms: 0.014 })
  const buffers = [wind, hullBuffer(ctx, 11.9, 0.14)]
  const waves = samples.surface
  if (!waves) return buffers
  const channels = Array.from({ length: waves.numberOfChannels }, (_, channel) => seamless(waves.getChannelData(channel), waves.sampleRate))
  return [...buffers, toBuffer(ctx, waves.sampleRate, ...channels)]
}

function deepBuffers(ctx: BaseAudioContext) {
  return {
    water: waterBuffer(ctx, { seconds: 11.7, bands: [[330, 0.8, 1], [620, 0.9, 0.9], [1100, 0.8, 0.5]], sway: 0.3, cycles: [1, 2, 3] }),
    fjord: waterBuffer(ctx, { seconds: 10.3, bands: [[196, 14, 1], [293, 18, 0.9], [441, 22, 0.6]], sway: 0.35, cycles: [1, 2, 3] }),
    rumble: rumbleBuffer(ctx, 9.1),
    nearSnaps: snapBuffer(ctx, 11.1, 34, 0.9),
    farSnaps: snapBuffer(ctx, 7.9, 9, 0.45),
    creaks: [creakBuffer(ctx, ICE), creakBuffer(ctx, ICE), creakBuffer(ctx, ICE)],
  }
}

/** Nền dưới nước. Lớp nước dải trung để loa điện thoại vẫn phát ra được. */
function startDeep({ ctx, deep }: Mixer, buffers: ReturnType<typeof deepBuffers>, isFjord: () => boolean) {
  const stops: Stop[] = []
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
  stops.push((at) => drift.stop(at))

  const fjord = layer(ctx, buffers.fjord, deep, stops)
  startRare(ctx, { buffers: buffers.creaks, first: 5, rest: [14, 38], isHeard: isFjord }, fjord, stops)
  return {
    stops,
    tone,
    water: layer(ctx, buffers.water, tone, stops),
    rumble: layer(ctx, buffers.rumble, deep, stops),
    nearSnaps: layer(ctx, buffers.nearSnaps, deep, stops),
    farSnaps: layer(ctx, buffers.farSnaps, deep, stops),
    fjord,
    wall: null as GainNode | null,
  }
}

interface Rare {
  buffers: AudioBuffer[]
  /** giây chờ tiếng đầu tiên */
  first: number
  /** quãng nghỉ ngắn nhất và dài nhất, giây */
  rest: [number, number]
  /** không có thì lúc nào cũng kêu */
  isHeard?: () => boolean
}

/** Tiếng hiếm ở xa. Tiếng đầu hẹn sẵn lúc khởi động, sau đó thưa và ngẫu nhiên. */
function startRare(ctx: BaseAudioContext, { buffers, first, rest, isHeard = () => true }: Rare, out: AudioNode, stops: Stop[]) {
  let timer: ReturnType<typeof setTimeout>
  const sound = (delay: number) => {
    const source = ctx.createBufferSource()
    source.buffer = buffers[Math.floor(Math.random() * buffers.length)]
    source.playbackRate.value = between(0.85, 1.12)
    source.connect(out)
    source.start(ctx.currentTime + delay)
  }
  const wait = () => {
    timer = setTimeout(() => {
      if (ctx.state === 'running' && isHeard()) sound(0)
      wait()
    }, between(...rest) * 1000)
  }
  sound(first)
  wait()
  stops.push(() => clearTimeout(timer))
}

/** Vách Hòn Mây */
function startWall(ctx: BaseAudioContext, buffers: AudioBuffer[], out: AudioNode, stops: Stop[]) {
  const [cave, current] = buffers
  const wall = layer(ctx, cave, out, stops)
  keepLooping(ctx, current, wall, stops)
  return wall
}

/** Nền một nơi trên bờ: vài vòng lặp và vài tiếng hiếm. */
interface Bed {
  loops: AudioBuffer[]
  rares: Rare[]
}

const BEDS: Record<Exclude<Place, 'sea'>, (ctx: BaseAudioContext) => Bed> = {
  // Bến cá: máy dầu nổ cầm chừng, người rì rầm, hải âu
  market: (ctx) => ({
    loops: [harbourBuffer(ctx, 11.6), engineBuffer(ctx, IDLE), crowdBuffer(ctx, 10.9, 5, 0.009)],
    rares: [{ buffers: [gullBuffer(ctx), gullBuffer(ctx)], first: 4, rest: [12, 35] }],
  }),
  // 5 giờ sáng ở Gành Rạn: vắng, chưa máy nào nổ
  dawn: (ctx) => ({
    loops: [
      waterBuffer(ctx, { seconds: 11.8, bands: [[520, 0.6, 1], [1700, 0.6, 0.7]], sway: 0.85, cycles: [2, 3, 5], rms: 0.026 }),
      hullBuffer(ctx, 9.7, 0.07),
      cricketBuffer(ctx, 7.3, 3, 0.0045),
    ],
    rares: [
      { buffers: [roosterBuffer(ctx), roosterBuffer(ctx)], first: 3, rest: [14, 40] },
      { buffers: [creakBuffer(ctx, WOOD), creakBuffer(ctx, WOOD), creakBuffer(ctx, WOOD)], first: 6.5, rest: [5, 14] },
    ],
  }),
  // Chiều về bến: vài người nói xa, chim về tổ
  dusk: (ctx) => ({
    loops: [
      waterBuffer(ctx, { seconds: 11.2, bands: [[460, 0.6, 1], [1400, 0.7, 0.6]], sway: 0.75, cycles: [2, 3, 5], rms: 0.026 }),
      hullBuffer(ctx, 9.3, 0.08),
      crowdBuffer(ctx, 10.1, 2, 0.009),
    ],
    rares: [
      { buffers: [birdBuffer(ctx), birdBuffer(ctx), birdBuffer(ctx)], first: 2, rest: [3, 10] },
      { buffers: [gullBuffer(ctx)], first: 7, rest: [18, 40] },
    ],
  }),
  // Ghe chạy: máy tạch tạch, nước xé hai bên mạn
  voyage: (ctx) => ({
    loops: [
      engineBuffer(ctx, CRUISE),
      waterBuffer(ctx, { seconds: 10.7, bands: [[650, 0.6, 0.8], [1800, 0.6, 1], [3300, 0.7, 0.6]], sway: 0.4, cycles: [3, 5, 8], rms: 0.028 }),
    ],
    rares: [],
  }),
  // Tối ở nhà lá: dế ngoài vườn, sóng xa qua vách, bếp còn than
  home: (ctx) => ({
    loops: [
      waterBuffer(ctx, { seconds: 11.9, bands: [[240, 0.7, 1], [480, 0.9, 0.5]], sway: 0.7, cycles: [1, 2, 3], rms: 0.025 }),
      cricketBuffer(ctx, 8.9, 5, 0.007),
      fireBuffer(ctx, 10.3),
    ],
    rares: [{ buffers: [frogBuffer(ctx), frogBuffer(ctx), frogBuffer(ctx)], first: 3.5, rest: [4, 13] }],
  }),
}

/** Cho một nền bờ kêu lên dần, trả về hàm tắt nó. */
function startBed({ ctx, world }: Mixer, { loops, rares }: Bed) {
  const stops: Stop[] = []
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(world)
  for (const buffer of loops) keepLooping(ctx, buffer, gain, stops)
  for (const rare of rares) startRare(ctx, rare, gain, stops)
  gain.gain.setTargetAtTime(1, ctx.currentTime, FADE)
  return () => {
    gain.gain.setTargetAtTime(0, ctx.currentTime, FADE)
    stopAll(stops, ctx.currentTime + FADE_OUT)
  }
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
  const { ctx, filter, surface } = mixer
  const seaLoops = surfaceBuffers(mixer)
  const underBuffers = deepBuffers(ctx)
  const wallBuffers = once(() => [caveBuffer(ctx), currentBuffer(ctx)])
  const beds = {
    dawn: once(() => BEDS.dawn(ctx)),
    dusk: once(() => BEDS.dusk(ctx)),
    market: once(() => BEDS.market(ctx)),
    voyage: once(() => BEDS.voyage(ctx)),
    home: once(() => BEDS.home(ctx)),
  }
  const seaStops: Stop[] = []
  let under: ReturnType<typeof startDeep> | null = null
  let leaveBed: (() => void) | null = null
  let place: Place = 'sea'
  let inFjord = false

  const startSea = () => seaLoops.forEach((buffer) => keepLooping(ctx, buffer, surface, seaStops))
  startSea()

  const riseToAir = (tau: number) => {
    const now = ctx.currentTime
    inFjord = false
    filter.frequency.setTargetAtTime(18000, now, 0.04)
    mixer.deep.gain.setTargetAtTime(0, now, 0.1)
    surface.gain.setTargetAtTime(OPEN_SEA[place], now, tau)
  }

  /** Độ sâu (mét) khi đầu ở dưới nước, null khi trên mặt. Gọi khoảng 10 lần mỗi giây. */
  const setDepth = (depth: number | null, zone: ZoneId) => {
    if (depth === null) return riseToAir(place === 'sea' ? 0.15 : FADE)
    const now = ctx.currentTime
    inFjord = zone === 'zone_fjord'
    filter.frequency.setTargetAtTime(Math.max(260, 900 - depth * 35), now, 0.04)
    mixer.deep.gain.setTargetAtTime(0.42, now, 0.1)
    surface.gain.setTargetAtTime(0.03 + 0.32 * fall(depth, 0, 12), now, 0.06)

    under ??= startDeep(mixer, underBuffers, () => inFjord)
    const { tone, water, rumble, nearSnaps, farSnaps, fjord, stops } = under
    if (zone === 'zone_wall') under.wall ??= startWall(ctx, wallBuffers(), tone, stops)
    const blend = BLENDS[zone](depth)
    tone.frequency.setTargetAtTime(blend.tone, now, 0.3)
    water.gain.setTargetAtTime(blend.water, now, 0.3)
    rumble.gain.setTargetAtTime(blend.rumble, now, 0.3)
    nearSnaps.gain.setTargetAtTime(blend.nearSnaps, now, 0.3)
    farSnaps.gain.setTargetAtTime(blend.farSnaps, now, 0.3)
    fjord.gain.setTargetAtTime(blend.fjord, now, 0.3)
    under.wall?.gain.setTargetAtTime(blend.wall, now, 0.3)
  }

  /** Chuyển nền theo nơi đang đứng. Gọi dồn dập cũng được, chỉ làm gì khi có thay đổi. */
  const setPlace = (next: Place) => {
    if (next === place) return
    const hadSea = OPEN_SEA[place] > 0
    place = next
    leaveBed?.()
    leaveBed = next === 'sea' ? null : startBed(mixer, beds[next]())
    if (!hadSea) startSea()
    if (OPEN_SEA[next] === 0) stopAll(seaStops, ctx.currentTime + FADE_OUT)
    if (next !== 'sea' && under) {
      stopAll(under.stops, ctx.currentTime + FADE_OUT)
      under = null
    }
    riseToAir(FADE)
  }

  /** Tạm giữ cho audio.ts tới khi nối setPlace. */
  const setAshore = (ashore: boolean) => setPlace(ashore ? 'market' : 'sea')
  return { setDepth, setPlace, setAshore }
}
