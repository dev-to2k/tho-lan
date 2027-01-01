import { LOW_OXYGEN } from '../game/balance.ts'
import type { GameState } from '../game/types.ts'
import type { Place } from './ambience.ts'
import type { Mixer } from './mixer.ts'

/** Nhạc nền tự sinh: compose() viết từng câu thành danh sách nốt, createMusic() phát dần theo giờ của ctx. */

type SceneId = 'boat' | 'reef' | 'fjord'
/** Mở màn: cận mặt cân, vác giỏ nhận việc, rồi ra bãi chờ xuống nước. */
export type Opening = 'scale' | 'walk' | 'wait'
type ScoreId = Opening | 'dawn' | 'home' | 'title'
type Mood = Pick<GameState, 'phase' | 'zone' | 'alert' | 'oxygen' | 'oxygenMax'>

interface Note {
  kind: 'pad' | 'tranh' | 'bau'
  /** giây theo ctx.currentTime */
  at: number
  length: number
  /** cao độ kiểu MIDI, 60 là Đô giữa */
  pitch: number
  volume: number
  pan: number
  attack: number
  release: number
  /** vuốt vào nốt từ cách chừng này nửa cung */
  slide: number
}

const BEAT = 0.8
const PHRASE_BEATS = 16
const PHRASE = BEAT * PHRASE_BEATS
const PAD_ATTACK = 3
const PAD_RELEASE = 4.5
const SLIDE = -1.6
/** Xếp lịch trước chừng này giây, đủ qua một lần máy khựng */
const LOOKAHEAD = 1.2
const TICK_MS = 300
/** Hằng số thời gian chuyển cảnh, khoảng 2 giây là xong */
const FADE = 0.7
const THIN_LEVEL = 0.35
const TENSION_FROM = 0.5
const TENSION_PEAK = 0.055

/** Ba hơi ngũ cung, chung nhau bốn nốt nên chuyển qua lại êm. */
const FA = [0, 2, 5, 7, 9]
const DO = [0, 2, 4, 7, 9]
const SI = [0, 2, 5, 7, 10]

interface Chord {
  scale: number[]
  bass: number
  upper: [number, number]
}

const chord = (scale: number[], bass: number, ...upper: [number, number]): Chord => ({ scale, bass, upper })

/** Một vòng 16 câu, khoảng 3 phút rưỡi. */
const WARM = [
  chord(FA, 53, 60, 69),
  chord(FA, 50, 60, 65),
  chord(DO, 48, 62, 67),
  chord(DO, 45, 60, 64),
  chord(FA, 53, 62, 69),
  chord(SI, 43, 62, 70),
  chord(SI, 46, 62, 65),
  chord(FA, 48, 60, 67),
  chord(FA, 50, 65, 69),
  chord(DO, 45, 60, 67),
  chord(SI, 46, 60, 65),
  chord(FA, 53, 60, 67),
  chord(SI, 43, 58, 65),
  chord(FA, 50, 57, 65),
  chord(FA, 48, 60, 65),
  chord(DO, 48, 60, 64),
]

/** Vịnh Sương: quãng năm trống, mỗi hợp âm ngân hai câu. */
const COLD = [
  chord(FA, 38, 50, 57),
  chord(SI, 43, 50, 58),
  chord(FA, 38, 48, 57),
  chord(DO, 45, 52, 57),
  chord(SI, 46, 53, 60),
  chord(FA, 41, 48, 55),
  chord(SI, 43, 53, 58),
  chord(DO, 45, 52, 55),
]

/** Hết một vòng thì dời giọng một quãng bốn hoặc năm. */
const KEYS = [0, 5, -2, 5]

/** Nét nhạc: [phách, bậc so với nốt gốc]. */
const MOTIFS = [
  [[0, 2], [1.5, 3], [2, 1], [4, 0]],
  [[0, 0], [1, 2], [2.5, 4], [3, 3], [5, 2]],
  [[0, 4], [1, 3], [3, 1], [3.5, 2]],
  [[0, 1], [0.5, 2], [2, 0], [4, -1], [5, 0]],
  [[0, 3], [2, 4], [2.5, 2], [4.5, 0]],
]

/** 0 là nét chính của vòng, 1 là nét đáp, null là nghỉ. */
const FORM = [0, 0, null, 1, 0, null, 1, null]

/** Nền đàn tranh rải: [phách, bậc]. */
const ROLLS = [
  [[0, 0], [0.5, 2], [1, 3], [2, 5], [3, 3]],
  [[0, 0], [1, 3], [1.5, 2], [2.5, 4], [3.5, 5]],
  [[0, 2], [0.5, 3], [1.5, 5], [2, 4], [3, 2]],
]

const SCENES = {
  boat: { chords: WARM, hold: 1, pad: 0.05, volume: 1.55, wet: 0.5, tilt: 1.7, glow: 7, register: 64, stretch: 1 },
  reef: { chords: WARM, hold: 1, pad: 0.05, volume: 0.72, wet: 1, tilt: 2.3, glow: 4, register: 60, stretch: 1.5 },
  fjord: { chords: COLD, hold: 2, pad: 0.06, volume: 0.66, wet: 1.1, tilt: 2.8, glow: 2.5, register: 50, stretch: 2 },
}

/** Nốt chép sẵn: [phách, cao độ, số phách ngân]. */
type Line = [beat: number, pitch: number, beats: number][]

interface Bar {
  pad: Line
  tranh: [beat: number, pitch: number][]
  bau: Line
}

/** Chủ đề Thợ Lặn: nhích lên rồi hụt xuống, lần sau mới vươn tới đỉnh và về nhà ở nốt Fa. */
const THEME: Line = [
  [0, 69, 1.5],
  [1.5, 72, 0.5],
  [2, 67, 2],
  [4, 69, 1],
  [5, 72, 0.5],
  [5.5, 74, 0.5],
  [6, 77, 2],
  [8, 74, 0.5],
  [8.5, 72, 0.5],
  [9, 67, 1],
  [10, 65, 4],
]

/** Nhá vài nốt đầu của chủ đề, `slow` lần chậm hơn. */
const hint = (count: number, from: number, slow = 1, shift = 0): Line =>
  THEME.slice(0, count).map(([beat, pitch, beats]) => [from + beat * slow, pitch + shift, beats * slow])

const held = (...pitches: number[]): Line => pitches.map((pitch) => [0, pitch, PHRASE_BEATS])

const SCALE_BARS: Bar[] = [
  { pad: held(38), tranh: [], bau: [[5, 57, 4]] },
  { pad: held(38, 45), tranh: [], bau: hint(2, 4, 2, -12) },
]

const WALK_BARS: Bar[] = [
  { pad: held(53, 60), tranh: [[0, 53], [2, 60], [3, 65], [8, 57], [10, 60]], bau: [] },
  { pad: held(50, 57), tranh: [[0, 50], [2, 57], [3, 62], [11, 65]], bau: hint(3, 5) },
  { pad: held(46, 62), tranh: [[0, 58], [2, 62], [3, 65], [8, 60], [10, 62]], bau: [] },
  { pad: held(48, 60), tranh: [[0, 55], [2, 60], [3, 67], [11, 64]], bau: hint(3, 5) },
]

/** Trầm giữ nốt Đô chưa chịu về Fa, nét nhạc hỏi mà chưa trả lời. */
const WAIT_BARS: Bar[] = [
  {
    pad: held(48, 60, 65),
    tranh: [[0, 60], [1, 65], [2, 67], [3, 72], [4, 60], [5, 65], [6, 67], [7, 72], [8, 62], [9, 65], [10, 69], [11, 74], [12, 62], [13, 67], [14, 69], [15, 74]],
    bau: [[4, 69, 1], [5, 72, 1], [6, 74, 3], [12, 72, 1], [13, 74, 3]],
  },
]

const DAWN_BARS: Bar[] = [
  { pad: held(60, 69, 72), tranh: [[0, 77], [1.5, 72], [9, 74]], bau: [] },
  { pad: held(57, 64, 72), tranh: [[3, 76], [4.5, 72]], bau: hint(4, 7) },
  { pad: held(58, 65, 74), tranh: [[0, 74], [1.5, 70], [10, 77]], bau: [] },
  { pad: held(60, 67, 74), tranh: [[4, 79], [5.5, 74]], bau: [[9, 74, 1.5], [10.5, 72, 0.5], [11, 67, 3]] },
]

/** Hai nốt đong đưa như nhịp võng. */
const HOME_BARS: Bar[] = [
  { pad: held(53, 60), tranh: [[0, 53], [2, 60], [8, 53], [10, 60]], bau: hint(3, 3.5, 2, -12) },
  { pad: held(50, 57), tranh: [[0, 50], [2, 57], [8, 50], [10, 57]], bau: [] },
  { pad: held(46, 62), tranh: [[0, 46], [2, 53], [8, 46], [10, 53]], bau: [[4, 62, 2], [7, 60, 1], [8, 55, 4]] },
  { pad: held(48, 60), tranh: [[0, 48], [2, 55], [8, 53]], bau: [] },
]

const TITLE: Bar = {
  pad: [
    [0, 41, 4], [0, 60, 4], [0, 69, 4],
    [4, 38, 2], [4, 57, 2], [4, 65, 2],
    [6, 46, 2.5], [6, 62, 2.5], [6, 70, 2.5],
    [8.5, 48, 1.5], [8.5, 60, 1.5], [8.5, 67, 1.5],
    [10, 41, 3], [10, 60, 3], [10, 69, 3],
  ],
  tranh: [
    [0, 53], [0.5, 60], [1, 65], [2, 72], [2.5, 67], [3, 65], [3.5, 60],
    [4, 50], [4.5, 57], [5, 62],
    // Lướt phím đẩy lên đỉnh câu.
    [5.35, 65], [5.48, 67], [5.61, 69], [5.74, 72], [5.87, 74], [6, 77],
    [6.5, 58], [7, 65], [7.5, 70],
    [8.5, 60], [9, 64], [9.5, 67],
    [10, 53], [10.5, 60], [11, 65], [11.5, 69], [12.25, 72], [13.25, 77],
  ],
  bau: THEME,
}
/** Hết chừng này phách thì nhạc cảnh đang có bắt đầu dâng lên lại */
const TITLE_BEATS = 10.5

const SCORES = {
  scale: { bars: SCALE_BARS, volume: 1, wet: 0.9, tilt: 1.7, glow: 3, pad: 0.035, tranh: 0, bau: 0.05 },
  walk: { bars: WALK_BARS, volume: 1, wet: 0.5, tilt: 2, glow: 5, pad: 0.05, tranh: 0.08, bau: 0.07 },
  wait: { bars: WAIT_BARS, volume: 1, wet: 0.6, tilt: 1.7, glow: 6, pad: 0.06, tranh: 0.07, bau: 0.1 },
  dawn: { bars: DAWN_BARS, volume: 1.35, wet: 1, tilt: 2.5, glow: 4, pad: 0.03, tranh: 0.05, bau: 0.07 },
  home: { bars: HOME_BARS, volume: 1.35, wet: 0.7, tilt: 2.8, glow: 2.5, pad: 0.045, tranh: 0.07, bau: 0.06 },
  title: { bars: [TITLE], volume: 1, wet: 0.7, tilt: 1.7, glow: 8, pad: 0.1, tranh: 0.13, bau: 0.26 },
}

const isScore = (id: SceneId | ScoreId): id is ScoreId => id in SCORES

const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)

/** Ngẫu nhiên có hạt giống: cùng hạt thì cùng bản nhạc. */
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Nhắc lại nét cũ nhưng đổi một chỗ. */
function vary(motif: number[][], chance: number) {
  if (chance < 0.35) return motif
  if (chance < 0.55) return motif.map(([beat, step], i) => [beat, i === motif.length - 1 ? 0 : step])
  if (chance < 0.75) return motif.map(([beat, step]) => [beat, step + 1])
  return motif.filter((_, i) => i !== 1)
}

/** Viết câu thứ `index` cho một cảnh, bắt đầu ở giây `start`. Hàm thuần, các nốt xếp theo thời gian. */
function compose(id: SceneId, index: number, start: number, seed: number): Note[] {
  const scene = SCENES[id]
  const random = seeded(seed + index * 7919)
  const cycle = Math.floor(index / WARM.length)
  const key = KEYS[cycle % KEYS.length]
  const { scale, bass, upper } = scene.chords[Math.floor(index / scene.hold) % scene.chords.length]
  const notes: Note[] = []

  const rootDegree = scale.indexOf(bass % 12)
  /** Bậc trong ngũ cung tính từ nốt gốc của hợp âm, gốc nằm từ `low` trở lên. */
  const degree = (step: number, low: number) => {
    const at = rootDegree + step
    const root = low + ((((bass - low) % 12) + 12) % 12)
    return root - scale[rootDegree] + scale[((at % 5) + 5) % 5] + 12 * Math.floor(at / 5) + key
  }
  const add = (kind: Note['kind'], beat: number, length: number, pitch: number, volume: number, pan = 0) => {
    const late = kind === 'pad' ? 0 : random() * 0.03
    notes.push({ kind, at: start + beat * BEAT + late, length, pitch, volume: volume * (0.85 + random() * 0.3), pan, attack: PAD_ATTACK, release: PAD_RELEASE, slide: SLIDE })
  }

  const part = FORM[index % FORM.length]
  const isRest = part === null

  // Dưới nước có câu để trống hẳn cho tiếng biển.
  if (id === 'boat' || index % 8 !== 7) {
    const length = PHRASE + PAD_RELEASE
    add('pad', 0, length, bass + key, scene.pad * 1.1)
    add('pad', 0, length, upper[0] + key, scene.pad, -0.5)
    add('pad', 0, length, upper[1] + key, scene.pad * 0.8, 0.5)
  }

  if (id === 'boat') {
    const roll = ROLLS[Math.floor(random() * ROLLS.length)]
    for (const [beat, step] of roll) add('tranh', beat, 2, degree(step, 55), 0.07)
    if (isRest) for (const [beat, step] of roll.slice(0, 3)) add('tranh', beat + 8, 2, degree(step + 1, 55), 0.055)
    // Lướt phím đàn tranh, thỉnh thoảng mới có.
    if (index % 4 === 3) for (let i = 0; i < 6; i++) add('tranh', 13 + i * 0.13, 1.5, degree(i, 60), 0.022 + i * 0.005)
  }

  if (id === 'reef' && isRest) {
    const pitch = degree(Math.floor(random() * 5), 67)
    add('tranh', 5, 3, pitch, 0.05, -0.5)
    add('tranh', 6.5, 3, pitch, 0.022, 0.5)
  }

  // Vịnh Sương chỉ nhắc vài nốt đầu, cách câu một lần.
  const isSilent = id === 'fjord' && index % 2 === 1
  if (part !== null && !isSilent) {
    const motif = MOTIFS[(cycle + part * 2) % MOTIFS.length]
    const varied = index % FORM.length === 0 ? motif : vary(motif, random())
    const line = id === 'fjord' ? varied.slice(0, 3) : varied
    line.forEach(([beat, step], i) => {
      const isLast = i === line.length - 1
      add('bau', 4 + beat * scene.stretch, isLast ? 4.5 : 2.6, degree(step, scene.register), isLast ? 0.085 : 0.1)
    })
  }
  return notes.sort((a, b) => a.at - b.at)
}

/** Đọc một câu chép sẵn thành nốt, bắt đầu ở giây `start`. */
function readBar(id: ScoreId, index: number, start: number, seed: number): Note[] {
  const { bars, pad, tranh, bau } = SCORES[id]
  const bar = bars[index % bars.length]
  const random = seeded(seed + index * 7919)
  const isTitle = id === 'title'
  const attack = isTitle ? 0.7 : PAD_ATTACK
  const notes: Note[] = []
  const add = (kind: Note['kind'], beat: number, pitch: number, length: number, volume: number, extra: Partial<Note> = {}) =>
    notes.push({ kind, at: start + beat * BEAT, pitch, length, volume, pan: 0, attack, release: PAD_RELEASE, slide: SLIDE, ...extra })

  bar.pad.forEach(([beat, pitch, beats], i) => {
    const isBridge = isTitle && beat < 10
    const release = isBridge ? 1.6 : PAD_RELEASE
    add('pad', beat, pitch, beats * BEAT + release, pad, { release, pan: [0, -0.5, 0.5][i % 3] })
  })
  for (const [beat, pitch] of bar.tranh) add('tranh', beat + random() * 0.03, pitch, 1.9, tranh * (0.8 + random() * 0.3))
  bar.bau.forEach(([beat, pitch, beats], i) => {
    // Đàn bầu vuốt từ nốt trước sang, chỉ nốt đầu mới lấy đà từ dưới lên.
    const slide = i === 0 ? SLIDE : Math.max(-3, Math.min(3, bar.bau[i - 1][1] - pitch))
    add('bau', beat, pitch, beats * BEAT + 1.4, bau, { slide })
  })
  return notes.sort((a, b) => a.at - b.at)
}

/** Sóng có `count` bồi âm, `strength` là độ mạnh của từng bồi âm. */
function wave(ctx: BaseAudioContext, count: number, strength: (n: number) => number) {
  const sines = Float32Array.from({ length: count + 1 }, (_, n) => (n === 0 ? 0 : strength(n)))
  return ctx.createPeriodicWave(new Float32Array(count + 1), sines)
}

/** Vang 2,6 giây, càng về cuối càng tối. Hạt giống cố định để lần chơi nào cũng vang như nhau. */
function hall(ctx: BaseAudioContext) {
  const random = seeded(3)
  const length = Math.floor(ctx.sampleRate * 2.6)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (const channel of [0, 1]) {
    const data = buffer.getChannelData(channel)
    let smooth = 0
    for (let i = 0; i < length; i++) {
      const left = 1 - i / length
      smooth += (random() * 2 - 1 - smooth) * (0.08 + 0.4 * left)
      data[i] = smooth * left ** 2.5
    }
  }
  return buffer
}

/** Đàn bầu: vuốt lên nốt rồi rung dần, tính sẵn thành một đường cong không tốn thêm node. */
function bend(frequency: number, length: number, from: number) {
  return Float32Array.from({ length: Math.ceil(length * 60) }, (_, i) => {
    const t = i / 60
    const slide = from * Math.exp(-t / 0.07)
    const depth = 0.16 * Math.min(1, Math.max(0, t - 0.35))
    return frequency * 2 ** ((slide + depth * Math.sin(t * 5.2 * 2 * Math.PI)) / 12)
  })
}

/** Dựng nhạc nhưng chưa phát: gọi schedule(until) để xếp các nốt tới giờ đó. Không dùng timer nên dựng offline được. */
export function createMusic({ ctx, music }: Mixer, seed: number) {
  const level = ctx.createGain()
  level.gain.value = 0
  level.connect(music)
  const reverb = ctx.createConvolver()
  reverb.buffer = hall(ctx)
  reverb.connect(level)

  const tranhWave = wave(ctx, 14, (n) => Math.sin(n * Math.PI * 0.18) / n ** 1.1)
  const bauWave = wave(ctx, 4, (n) => 1 / n ** 2.6)

  const createScene = (id: SceneId | ScoreId) => {
    const { tilt, volume, wet, glow } = isScore(id) ? SCORES[id] : SCENES[id]
    const fader = ctx.createGain()
    fader.gain.value = 0
    fader.connect(level)
    const send = ctx.createGain()
    send.gain.value = wet
    fader.connect(send).connect(reverb)
    return { id, fader, volume, glow, padWave: wave(ctx, 6, (n) => 1 / n ** tilt), origin: 0, phrase: -1, queue: [] as Note[] }
  }
  type Scene = ReturnType<typeof createScene>
  const scenes = new Map<SceneId | ScoreId, Scene>()
  /** Cảnh nào cần tới mới dựng. */
  function sceneOf(id: SceneId | ScoreId) {
    const made = scenes.get(id) ?? createScene(id)
    scenes.set(id, made)
    return made
  }
  let scene = sceneOf('boat')

  // Hai tiếng trầm lệch nhau chút xíu nên rung chậm, chỉ nghe khi con vật sắp chạy.
  const tension = ctx.createGain()
  tension.gain.value = 0
  tension.connect(level)
  for (const frequency of [73.4, 75.6]) {
    const drone = ctx.createOscillator()
    drone.setPeriodicWave(scene.padWave)
    drone.frequency.value = frequency
    drone.connect(tension)
    drone.start()
  }

  function voice(shape: PeriodicWave, frequency: number, out: AudioNode, at: number, end: number) {
    const oscillator = ctx.createOscillator()
    oscillator.setPeriodicWave(shape)
    oscillator.frequency.value = frequency
    oscillator.connect(out)
    oscillator.start(at)
    oscillator.stop(end)
    return oscillator
  }

  function sound({ fader, padWave, glow }: Scene, { kind, length, pitch, volume, pan, attack, release, slide, at: wanted }: Note) {
    const at = Math.max(wanted, ctx.currentTime)
    const end = wanted + length
    const frequency = hertz(pitch)
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(0, at)
    if (pan === 0) {
      amp.connect(fader)
    } else {
      const panner = ctx.createStereoPanner()
      panner.pan.value = pan
      amp.connect(panner).connect(fader)
    }

    if (kind === 'pad') {
      amp.gain.linearRampToValueAtTime(volume, at + attack)
      amp.gain.setValueAtTime(volume, end - release)
      amp.gain.linearRampToValueAtTime(0, end)
      voice(padWave, frequency, amp, at, end)
      // Nốt trầm giữ một tiếng cho chắc, nốt trên thêm một tiếng lệch cho dày.
      if (pan !== 0) voice(padWave, frequency * 1.003, amp, at, end)
      return
    }

    amp.gain.linearRampToValueAtTime(volume, at + (kind === 'bau' ? 0.025 : 0.005))
    amp.gain.exponentialRampToValueAtTime(0.0001, end)
    if (kind === 'bau') {
      voice(bauWave, frequency, amp, at, end).frequency.setValueCurveAtTime(bend(frequency, length, slide), at, length)
      return
    }
    const filter = ctx.createBiquadFilter()
    filter.frequency.setValueAtTime(frequency * glow, at)
    filter.frequency.exponentialRampToValueAtTime(frequency * 1.3, at + length * 0.6)
    filter.connect(amp)
    voice(tranhWave, frequency, filter, at, end)
  }

  let wantedLevel = 0
  let wantedTension = 0
  let hasScene = false
  let opening: Opening | null = null
  let titleUntil = 0
  /** Giờ câu số 0 của ba cảnh tự sinh. Dùng chung nên đổi cảnh vẫn cùng hợp âm. */
  let epoch = 0
  let lastMood: [Mood, Place] | null = null

  /** Phát các nốt của cảnh tới giây `until`. Nốt đã lỡ thì bỏ, không dồn lại. */
  function drain(from: Scene, until: number) {
    const now = ctx.currentTime
    while (from.queue.length > 0 && from.queue[0].at <= until) {
      const note = from.queue.shift()!
      const isPad = note.kind === 'pad'
      const isMissed = now > (isPad ? note.at + note.length - note.release - note.attack : note.at)
      const isThinned = !isPad && wantedLevel < 1
      // Nhạc tên game đang chạy thì cảnh bên dưới không gảy chen vào.
      const isCovered = !isPad && from.id !== 'title' && note.at < titleUntil
      if (!isMissed && !isThinned && !isCovered) sound(from, note)
    }
  }

  /** Xếp mọi nốt tới giây `until`. */
  function schedule(until: number) {
    if (wantedLevel === 0) return
    if (titleUntil > 0) drain(sceneOf('title'), until)
    const { id } = scene
    const origin = isScore(id) ? scene.origin : epoch
    const turnTo = (phrase: number) => {
      scene.phrase = phrase
      const start = origin + phrase * PHRASE
      scene.queue = isScore(id) ? readBar(id, phrase, start, seed) : compose(id, phrase, start, seed)
    }
    const current = Math.floor((ctx.currentTime - origin) / PHRASE)
    if (scene.phrase < current) turnTo(current)
    drain(scene, until)
    while (scene.queue.length === 0 && origin + (scene.phrase + 1) * PHRASE <= until) {
      turnTo(scene.phrase + 1)
      drain(scene, until)
    }
  }

  const glide = (param: AudioParam, value: number, time = FADE) => param.setTargetAtTime(value, ctx.currentTime, time)

  /** Đổi sắc thái theo tình huống. Gọi dày cũng được, chỉ chạm vào gain khi có gì đổi. */
  function setMood(mood: Mood, place: Place = 'sea') {
    const { phase, zone, alert, oxygen, oxygenMax } = mood
    if (phase === 'paused') return
    lastMood = [mood, place]
    const isDiving = phase === 'diving'
    if (isDiving) opening = null

    let nextLevel = 1
    if (phase === 'blackout') nextLevel = 0
    else if (isDiving && oxygen / oxygenMax <= LOW_OXYGEN) nextLevel = THIN_LEVEL
    if (nextLevel !== wantedLevel) glide(level.gain, nextLevel)
    wantedLevel = nextLevel

    const scare = isDiving ? Math.max(0, (alert ?? 0) - TENSION_FROM) / (1 - TENSION_FROM) : 0
    const nextTension = Math.round(scare * 10) / 10
    if (nextTension !== wantedTension) glide(tension.gain, nextTension * TENSION_PEAK, 0.5)
    wantedTension = nextTension

    // Lúc ngất thì giữ nguyên cảnh, chỉ nhỏ dần.
    if (phase === 'blackout') return
    const nextScene = sceneOf(isDiving ? diveScene(zone) : shoreScene(place))
    if (nextScene === scene && hasScene) return
    if (nextScene !== scene) fade(scene, 0)
    enter(nextScene)
    hasScene = true
  }

  const diveScene = (zone: Mood['zone']) => (zone === 'zone_fjord' ? 'fjord' : 'reef')

  function shoreScene(place: Place): SceneId | ScoreId {
    if (opening) return opening
    return place === 'dawn' || place === 'home' ? place : 'boat'
  }

  /** Bỏ các lần chỉnh còn hẹn sẵn rồi mới trượt sang mức mới. */
  function fade({ fader }: Scene, value: number, at = ctx.currentTime, time = FADE) {
    fader.gain.cancelScheduledValues(ctx.currentTime)
    fader.gain.setTargetAtTime(value, at, time)
  }

  function enter(next: Scene) {
    const now = ctx.currentTime
    const isTitleOn = now < titleUntil
    fade(next, next.volume, Math.max(now, titleUntil), isTitleOn ? 1.2 : FADE)
    scene = next
    if (!isScore(next.id)) return
    // Câu chép sẵn vào ngay phách tới, nối tiếp câu lần trước còn dở.
    const beat = Math.ceil((now + 0.35) / BEAT) * BEAT
    next.origin = beat - (next.phrase + 1) * PHRASE
    next.queue = []
  }

  /** Nhạc mở màn. Mỗi đoạn lặp mãi tới khi gọi đoạn sau, playTitle() hoặc lúc lặn. Bấm bỏ qua thì gọi với null. */
  function playOpening(part: Opening | null = 'scale') {
    opening = part
    if (lastMood) setMood(...lastMood)
  }

  /** Chủ đề chính, một lần lúc hiện tên game, xong thì nhạc của cảnh hiện tại dâng lên. */
  function playTitle() {
    const now = ctx.currentTime
    if (now < titleUntil) return
    const start = now + 0.05
    titleUntil = start + TITLE_BEATS * BEAT
    fade(scene, 0, now, 0.4)
    // Dựng cảnh mới từ câu số 0: cùng hợp âm Fa với nốt cuối của chủ đề, nốt cũ không dội lại.
    scenes.clear()
    epoch = titleUntil - PAD_ATTACK / 2
    enter(sceneOf(scene.id))
    const title = sceneOf('title')
    title.fader.gain.value = title.volume
    title.queue = readBar('title', 0, start, seed)
    playOpening(null)
    schedule(now + LOOKAHEAD)
  }

  return { setMood, schedule, playOpening, playTitle }
}

/** Nhạc nền chạy mãi. ctx dừng thì đồng hồ của nó dừng theo, lúc chạy lại nhạc đi tiếp. */
export function startMusic(mixer: Mixer) {
  const { ctx } = mixer
  const { schedule, ...controls } = createMusic(mixer, Math.floor(Math.random() * 1e9))
  setInterval(() => {
    if (ctx.state === 'running') schedule(ctx.currentTime + LOOKAHEAD)
  }, TICK_MS)
  return controls
}
