import { cloudOf, flow, looseBubbles } from './breath.ts'
import { around } from './catch.ts'
import { play, type Mixer } from './mixer.ts'
import { hiss, tone } from './synth.ts'

/** wood: cầu ván, sand: cát ẩm, wade: nước nông */
export type Ground = 'wood' | 'sand' | 'wade'

/** Hai lần ván cọt kẹt cách nhau ít nhất chừng này bước */
const CREAK_GAP = 3
/** Qua khoảng nghỉ thì mỗi bước có chừng này khả năng kêu, tính ra trung bình 6 bước một lần */
const CREAK_CHANCE = 0.25

const textures = new WeakMap<Mixer, { sand: AudioBuffer; creak: AudioBuffer; plank: AudioBuffer }>()
/** Chân trái -1, chân phải 1 */
let side = 1
let sinceCreak = 0

/** Hạt cát cọ nhau: hàng nghìn tiếng tách li ti, to nhỏ khác nhau. */
function sandBuffer(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let grain = 0; grain < 6000; grain++) {
    const start = Math.floor(Math.random() * (data.length - 200))
    const level = 0.5 * Math.random() ** 2
    const decay = around(35, 0.6)
    for (let i = 0; i < 200; i++) data[start + i] += (Math.random() * 2 - 1) * level * Math.exp(-i / decay)
  }
  return buffer
}

/** Ván cọt kẹt: gỗ dính rồi trượt thành chuỗi giật, mỗi cú giật làm thớ gỗ rung. */
function creakBuffer(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, rate * 0.4, rate)
  const data = buffer.getChannelData(0)
  for (let at = 0; at < 0.33; at += around(0.013 - at * 0.015, 0.12)) {
    const start = Math.floor(at * rate)
    const level = Math.sin((Math.PI * at) / 0.33) * around(0.5, 0.3)
    for (let i = 0; i < rate * 0.03; i++) {
      const time = i / rate
      const ring = Math.sin(2 * Math.PI * 430 * time) + 0.6 * Math.sin(2 * Math.PI * 1010 * time) + 0.25 * Math.sin(2 * Math.PI * 1730 * time)
      data[start + i] += level * ring * Math.exp(-time / 0.005)
    }
  }
  return buffer
}

/** Gõ ván: da chân chạm gỗ rồi ba thớ gỗ trong dải 400-1500 Hz rung lên, tắt nhanh. */
function plankBuffer(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, rate * 0.15, rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const time = i / rate
    const wave = (frequency: number, ring: number) => Math.sin(2 * Math.PI * frequency * time) * Math.exp(-time / ring)
    const skin = (Math.random() * 2 - 1) * Math.exp(-time / 0.004)
    data[i] = Math.min(1, time / 0.002) * (0.5 * wave(470, 0.022) + 0.35 * wave(790, 0.015) + 0.2 * wave(1290, 0.009) + 0.15 * skin)
  }
  return buffer
}

/** Dựng một lần cho mỗi bộ trộn, không cấp phát lại ở từng bước. */
function texturesOf(mixer: Mixer) {
  const built = textures.get(mixer) ?? { sand: sandBuffer(mixer.ctx), creak: creakBuffer(mixer.ctx), plank: plankBuffer(mixer.ctx) }
  textures.set(mixer, built)
  return built
}

/** Phát một buffer dựng sẵn, cao độ lệch đôi chút mỗi lần. */
function strike({ ctx }: Mixer, buffer: AudioBuffer, out: AudioNode, volume: number, delay: number) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = around(0.95, 0.15)
  const gain = ctx.createGain()
  gain.gain.value = volume
  source.connect(gain).connect(out)
  source.start(ctx.currentTime + delay)
}

interface Step {
  out: AudioNode
  /** độ to, khác nhau đôi chút ở mỗi bước */
  level: number
  /** chạy thì bước ngắn lại, nhỏ hơn 1 */
  pace: number
}

/** Gót chân trần thịch xuống, ván rung trầm, da chân chạm gỗ. */
function onWood(mixer: Mixer, { out, level, pace }: Step) {
  const { ctx } = mixer
  const { plank, creak } = texturesOf(mixer)
  const pitch = around(215, 0.12)
  tone(ctx, out, { frequency: around(105, 0.08), to: 62, peak: 0.11 * level, attack: 0.006, release: 0.13 * pace })
  tone(ctx, out, { frequency: pitch, to: pitch * 0.9, type: 'triangle', peak: 0.07 * level, attack: 0.008, release: 0.2 * pace, delay: 0.008 })
  strike(mixer, plank, out, 0.48 * level, 0)
  sinceCreak++
  if (sinceCreak < CREAK_GAP || Math.random() > CREAK_CHANCE) return
  sinceCreak = 0
  strike(mixer, creak, out, 0.07 * level, 0.09)
}

/** Gót lún xuống rồi mũi chân đẩy cát ra sau. */
function onSand(mixer: Mixer, { out, level, pace }: Step) {
  const { ctx } = mixer
  const noise = texturesOf(mixer).sand
  const grit = around(1250, 0.15)
  tone(ctx, out, { frequency: around(95, 0.1), to: 60, peak: 0.09 * level, attack: 0.015, release: 0.1 * pace })
  hiss(ctx, out, { noise, from: grit, to: grit * 0.6, q: 0.6, peak: 1.6 * level, attack: 0.03, release: 0.16 * pace })
  hiss(ctx, out, { noise, from: grit * 0.9, to: grit * 1.3, q: 0.6, peak: 1.15 * level, attack: 0.06 * pace, release: 0.14 * pace, delay: around(0.13, 0.15) * pace })
}

/** Chân rẽ nước, bọt lóc bóc, rồi nước rút quanh bắp chân. */
function inShallows(mixer: Mixer, { out, level, pace }: Step) {
  const { ctx, noise } = mixer
  hiss(ctx, out, { noise, from: around(1100, 0.15), to: 380, q: 0.7, peak: 0.52 * level, attack: 0.035, release: 0.2 * pace })
  hiss(ctx, out, { noise: cloudOf(mixer), from: around(900, 0.2), to: 500, q: 0.5, peak: 0.85 * level, attack: 0.05, release: 0.35 * pace, delay: 0.05 })
  hiss(ctx, out, { noise, from: around(600, 0.15), to: 260, q: 0.8, peak: 0.17 * level, attack: 0.12 * pace, release: 0.24 * pace, delay: 0.16 * pace })
}

const STEP = { wood: onWood, sand: onSand, wade: inShallows }

/** Một bàn chân chạm xuống. */
export function footstep(mixer: Mixer, ground: Ground, isRunning: boolean) {
  side = -side
  const out = mixer.ctx.createStereoPanner()
  out.pan.value = side * around(0.18, 0.3)
  out.connect(mixer.world)
  // chạy thì bước dày hơn nên mỗi bước nhỏ lại, cộng dồn vẫn ngang lúc đi
  STEP[ground](mixer, { out, level: around(isRunning ? 0.88 : 1, 0.18), pace: isRunning ? 0.75 : 1 })
}

/** Chúi xuống lúc chưa có kính: nước phủ qua đầu, bọt ào lên, rồi lặng hẳn. */
export function diveUnder(mixer: Mixer) {
  const { ctx, direct, noise } = mixer
  play(mixer, 'splash-in', { out: direct, volume: 0.15, rate: 0.7 })
  // mặt nước khép lại trên đầu: tiếng ào tối dần rất nhanh
  flow(mixer, { buffer: noise, shape: [0, 0.45, 1, 0.55, 0.28, 0.14, 0.06, 0.02, 0], volume: 0.36, seconds: 1.7, filters: [{ type: 'lowpass', from: 2600, to: 110 }] })
  // tai chìm vào nước: một cú trầm dài
  tone(ctx, direct, { frequency: 120, to: 42, peak: 0.22, attack: 0.3, release: 1.9, delay: 0.1 })
  tone(ctx, direct, { frequency: 240, to: 84, peak: 0.065, attack: 0.3, release: 1.3, delay: 0.1 })
  flow(mixer, { buffer: cloudOf(mixer), shape: [0, 0.5, 1, 0.85, 0.55, 0.3, 0.14, 0.05, 0], volume: 0.85, seconds: 1.8, delay: 0.2, filters: [{ type: 'lowpass', from: 3200, to: 380 }] })
  looseBubbles(mixer, 3, 0.07, 1.7, 0.6)
}
