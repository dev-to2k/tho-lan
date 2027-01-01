import { LOW_OXYGEN } from '../game/balance.ts'
import type { GameState } from '../game/types.ts'
import type { Mixer } from './mixer.ts'

/** Nhạc nền tự sinh: compose() viết từng câu thành danh sách nốt, createMusic() phát dần theo giờ của ctx. */

type SceneId = 'boat' | 'reef' | 'fjord'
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
}

const BEAT = 0.8
const PHRASE_BEATS = 16
const PHRASE = BEAT * PHRASE_BEATS
const PAD_ATTACK = 3
const PAD_RELEASE = 4.5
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

/** Viết câu thứ `index` cho một cảnh. Hàm thuần, các nốt xếp theo thời gian. */
function compose(id: SceneId, index: number, seed: number): Note[] {
  const scene = SCENES[id]
  const random = seeded(seed + index * 7919)
  const cycle = Math.floor(index / WARM.length)
  const key = KEYS[cycle % KEYS.length]
  const { scale, bass, upper } = scene.chords[Math.floor(index / scene.hold) % scene.chords.length]
  const start = index * PHRASE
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
    notes.push({ kind, at: start + beat * BEAT + late, length, pitch, volume: volume * (0.85 + random() * 0.3), pan })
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
function bend(frequency: number, length: number) {
  return Float32Array.from({ length: Math.ceil(length * 60) }, (_, i) => {
    const t = i / 60
    const slide = -1.6 * Math.exp(-t / 0.07)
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

  const createScene = (id: SceneId) => {
    const { tilt, volume, wet } = SCENES[id]
    const fader = ctx.createGain()
    fader.gain.value = 0
    fader.connect(level)
    const send = ctx.createGain()
    send.gain.value = wet
    fader.connect(send).connect(reverb)
    return { id, fader, volume, padWave: wave(ctx, 6, (n) => 1 / n ** tilt), phrase: -1, queue: [] as Note[] }
  }
  const scenes = { boat: createScene('boat'), reef: createScene('reef'), fjord: createScene('fjord') }
  let scene = scenes.boat

  // Hai tiếng trầm lệch nhau chút xíu nên rung chậm, chỉ nghe khi con vật sắp chạy.
  const tension = ctx.createGain()
  tension.gain.value = 0
  tension.connect(level)
  for (const frequency of [73.4, 75.6]) {
    const drone = ctx.createOscillator()
    drone.setPeriodicWave(scenes.boat.padWave)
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

  function sound({ kind, length, pitch, volume, pan, at: wanted }: Note) {
    const at = Math.max(wanted, ctx.currentTime)
    const end = wanted + length
    const frequency = hertz(pitch)
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(0, at)
    if (pan === 0) {
      amp.connect(scene.fader)
    } else {
      const panner = ctx.createStereoPanner()
      panner.pan.value = pan
      amp.connect(panner).connect(scene.fader)
    }

    if (kind === 'pad') {
      amp.gain.linearRampToValueAtTime(volume, at + PAD_ATTACK)
      amp.gain.setValueAtTime(volume, end - PAD_RELEASE)
      amp.gain.linearRampToValueAtTime(0, end)
      voice(scene.padWave, frequency, amp, at, end)
      // Nốt trầm giữ một tiếng cho chắc, nốt trên thêm một tiếng lệch cho dày.
      if (pan !== 0) voice(scene.padWave, frequency * 1.003, amp, at, end)
      return
    }

    amp.gain.linearRampToValueAtTime(volume, at + (kind === 'bau' ? 0.025 : 0.005))
    amp.gain.exponentialRampToValueAtTime(0.0001, end)
    if (kind === 'bau') {
      voice(bauWave, frequency, amp, at, end).frequency.setValueCurveAtTime(bend(frequency, length), at, length)
      return
    }
    const filter = ctx.createBiquadFilter()
    filter.frequency.setValueAtTime(frequency * SCENES[scene.id].glow, at)
    filter.frequency.exponentialRampToValueAtTime(frequency * 1.3, at + length * 0.6)
    filter.connect(amp)
    voice(tranhWave, frequency, filter, at, end)
  }

  let wantedLevel = 0
  let wantedTension = 0
  let hasScene = false

  /** Xếp mọi nốt tới giây `until`. Nốt đã lỡ thì bỏ, không dồn lại. */
  function schedule(until: number) {
    if (wantedLevel === 0) return
    const now = ctx.currentTime
    const current = Math.floor(now / PHRASE)
    const turnTo = (phrase: number) => {
      scene.phrase = phrase
      scene.queue = compose(scene.id, phrase, seed)
    }
    if (scene.phrase < current) turnTo(current)
    while (true) {
      const note = scene.queue[0]
      if (!note) {
        if ((scene.phrase + 1) * PHRASE > until) return
        turnTo(scene.phrase + 1)
        continue
      }
      if (note.at > until) return
      scene.queue.shift()
      const isPad = note.kind === 'pad'
      const isMissed = isPad ? now > note.at + PHRASE - PAD_ATTACK : now > note.at
      const isThinned = !isPad && wantedLevel < 1
      if (!isMissed && !isThinned) sound(note)
    }
  }

  const glide = (param: AudioParam, value: number, time = FADE) => param.setTargetAtTime(value, ctx.currentTime, time)

  /** Đổi sắc thái theo tình huống. Gọi dày cũng được, chỉ chạm vào gain khi có gì đổi. */
  function setMood({ phase, zone, alert, oxygen, oxygenMax }: Mood) {
    if (phase === 'paused') return
    const isDiving = phase === 'diving'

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
    const diveScene = zone === 'zone_fjord' ? scenes.fjord : scenes.reef
    const nextScene = isDiving ? diveScene : scenes.boat
    if (nextScene === scene && hasScene) return
    if (nextScene !== scene) glide(scene.fader.gain, 0)
    glide(nextScene.fader.gain, nextScene.volume)
    scene = nextScene
    hasScene = true
  }

  return { setMood, schedule }
}

/** Nhạc nền chạy mãi. ctx dừng thì đồng hồ của nó dừng theo, lúc chạy lại nhạc đi tiếp. */
export function startMusic(mixer: Mixer) {
  const { ctx } = mixer
  const { setMood, schedule } = createMusic(mixer, Math.floor(Math.random() * 1e9))
  setInterval(() => {
    if (ctx.state === 'running') schedule(ctx.currentTime + LOOKAHEAD)
  }, TICK_MS)
  return { setMood }
}
