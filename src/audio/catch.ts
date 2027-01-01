import type { SpeciesId } from '../game/types.ts'
import { looseBubbles } from './breath.ts'
import { play, type Mixer } from './mixer.ts'
import { hiss, tone } from './synth.ts'

export interface Hit {
  /** giây, tính từ đầu cụm */
  at: number
  frequency: number
  /** độ ngân, giây: vỏ khoảng 0,002, đá và gỗ 0,01 trở lên */
  ring: number
  level: number
}

const NOTE = { C4: 262, F4: 349, G4: 392, A4: 440, C5: 523, F5: 698, G5: 784, A5: 880, C6: 1047 }

/** Cảnh giác từ mức này trở lên mới có tiếng lách cách */
const CALM = 0.25

/** Số ngẫu nhiên quanh `value`, lệch tối đa `spread` lần */
export const around = (value: number, spread: number) => value * (1 + (Math.random() * 2 - 1) * spread)
export const times = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))

/** Một cú gõ: chớp nhiễu cực ngắn làm vật cứng rung lên rồi tắt, đỉnh bằng `level`. */
function strike(rate: number, { frequency, ring, level }: Hit) {
  const wave = new Float32Array(Math.ceil(ring * 7 * rate))
  const radius = Math.exp(-1 / (ring * rate))
  const turn = 2 * radius * Math.cos((2 * Math.PI * frequency) / rate)
  let [last, before, top] = [0, 0, 0]
  for (let i = 0; i < wave.length; i++) {
    const push = (Math.random() * 2 - 1) * Math.exp(-i / (0.0006 * rate))
    const now = push + turn * last - radius * radius * before
    before = last
    last = now
    wave[i] = now
    top = Math.max(top, Math.abs(now))
  }
  return wave.map((value) => (value / top) * level)
}

/** Dựng cả cụm gõ vào một buffer nên chỉ tốn hai node; đỉnh cụm luôn bằng `volume`. */
export function knock({ ctx, direct }: Mixer, hits: Hit[], volume: number) {
  const rate = ctx.sampleRate
  const seconds = Math.max(...hits.map(({ at, ring }) => at + ring * 7))
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * rate) + 1, rate)
  const data = buffer.getChannelData(0)
  for (const hit of hits) {
    const start = Math.floor(hit.at * rate)
    strike(rate, hit).forEach((value, i) => (data[start + i] += value))
  }
  const top = data.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const gain = ctx.createGain()
  gain.gain.value = volume / top
  source.connect(gain).connect(direct)
  source.start()
}

/** Vỏ kitin: tiếng tách khô, thêm một họa âm lệch cho khỏi giống tiếng bíp. */
export function chitin(at: number, frequency: number, level: number): Hit[] {
  return [
    { at, frequency, ring: 0.0018, level },
    { at, frequency: frequency * 1.63, ring: 0.001, level: level * 0.6 },
  ]
}

/** Vật nặng gõ đá: thân trầm và đầu gõ sáng, loa điện thoại nghe được phần sáng. */
export function thunk(at: number, frequency: number, level: number): Hit[] {
  return [
    { at, frequency, ring: 0.022, level },
    { at, frequency: frequency * 2.7, ring: 0.009, level: level * 0.6 },
    { at, frequency: frequency * 7.5, ring: 0.002, level: level * 0.35 },
  ]
}

/** Chuông nhỏ, các nốt cách nhau `gap` giây. */
export function chime({ ctx, direct }: Mixer, notes: number[], { peak, gap, delay }: { peak: number; gap: number; delay: number }) {
  notes.forEach((frequency, i) => {
    const at = delay + i * gap
    const release = i === notes.length - 1 ? 1.1 : 0.6
    tone(ctx, direct, { frequency, type: 'triangle', peak, attack: 0.006, release, delay: at })
    tone(ctx, direct, { frequency: frequency * 2, peak: peak * 0.3, attack: 0.004, release: 0.25, delay: at })
  })
}

/** Que tre gõ đá: hai cú sát nhau như que nảy lại. */
export function poke(mixer: Mixer) {
  const pitch = around(430, 0.08)
  knock(mixer, [...thunk(0, pitch, 1), ...thunk(around(0.075, 0.15), pitch * 1.12, 0.35)], 0.27)
}

/** Con vật vừa giật mình: một cú đập vỏ to rồi chân cào loạn, thưa dần và trầm dần. */
export function alarmed(mixer: Mixer) {
  const scrabble = times(10, (i) => chitin(0.06 + 0.012 * i + 0.0035 * i * i, around(3000 - i * 150, 0.12), 0.6 - i * 0.045))
  knock(mixer, [...thunk(0, 620, 1), ...chitin(0.004, 2400, 0.9), ...scrabble.flat()], 0.42)
}

/** Một cụm lách cách khi con vật đang căng; alert 0..1, càng gần 1 càng dồn, sáng và to. */
export function rattle(mixer: Mixer, alert: number) {
  const tension = Math.min(1, Math.max(0, (alert - CALM) / (1 - CALM)))
  const pitch = around(1900 + 1500 * tension, 0.08)
  const perGroup = Math.round(3 + 4 * tension)
  const spacing = 0.026 - 0.017 * tension
  const hits: Hit[] = []
  let at = 0
  // Mỗi cụm là một lần râu cọ vào hốc: dính, trượt, dính, trượt.
  for (let group = 0; group < 1 + Math.round(2 * tension); group++) {
    for (let i = 0; i < perGroup; i++) {
      hits.push(...chitin(at, around(pitch * (1 + i * 0.04), 0.06), around(0.8, 0.25)))
      at += around(spacing, 0.3)
    }
    at += around(0.03, 0.4)
  }
  knock(mixer, hits, 0.09 * 4.4 ** tension)
}

/** Tôm búng đuôi: mỗi cú một tiếng thụp và một luồng nước, xa dần nên trầm và nhỏ dần. */
function tailFlips(mixer: Mixer) {
  const { ctx, direct, noise } = mixer
  times(5, (i) => {
    const away = 0.74 ** i
    const delay = i * around(0.125, 0.08)
    tone(ctx, direct, { frequency: 210 * away ** 0.5, to: 65, peak: 0.5 * away, attack: 0.004, release: 0.1, delay })
    hiss(ctx, direct, { noise, from: 1500 * away, to: 350 * away, q: 0.8, peak: 0.8 * away, attack: 0.015, release: 0.13, delay })
  })
  looseBubbles(mixer, 7, 0.22, 0.1, 0.7)
}

/** Cua lê chân: gõ đá nặng, chậm, nhỏ dần, lẫn tiếng cào cát. */
function heavyWalk(mixer: Mixer) {
  const { ctx, direct, noise } = mixer
  const steps = times(7, (i) => thunk(i * 0.15 + Math.random() * 0.05, around(260, 0.18), around(1 - i * 0.11, 0.1)))
  knock(mixer, steps.flat(), 0.58)
  times(3, (i) =>
    hiss(ctx, direct, { noise, from: 1100, to: 500, q: 0.7, peak: 0.3 - i * 0.07, attack: 0.1, release: 0.22, delay: 0.05 + i * 0.32 }),
  )
}

export function escaped(mixer: Mixer, species: SpeciesId) {
  if (species === 'green_lobster' || species === 'ornate_lobster') return tailFlips(mixer)
  if (species === 'king_crab') return heavyWalk(mixer)
  knock(mixer, thunk(0, 700, 1), 0.3)
  play(mixer, 'bubble', { out: mixer.direct, volume: 0.3 })
}

/** Chạm vào con vật trước, chuông thưởng sau; loài càng hiếm chuông càng dài. */
export function caught(mixer: Mixer, species: SpeciesId) {
  switch (species) {
    case 'top_shell':
      knock(mixer, [...thunk(0, 880, 1), ...thunk(0.07, 1150, 0.5), ...thunk(0.12, 1020, 0.25)], 0.3)
      return chime(mixer, [NOTE.C5, NOTE.G5], { peak: 0.2, gap: 0.1, delay: 0.2 })
    case 'green_lobster':
    case 'ornate_lobster': {
      const struggle = times(16, (i) => chitin(i * 0.028 + Math.random() * 0.02, around(2500, 0.25), around(0.7 - i * 0.03, 0.3)))
      const flaps = times(4, (i) => thunk(i * around(0.11, 0.1), around(300, 0.1), 1 - i * 0.18))
      knock(mixer, [...struggle, ...flaps].flat(), 0.35)
      return chime(mixer, [NOTE.C5, NOTE.F5, NOTE.A5], { peak: 0.18, gap: 0.1, delay: 0.42 })
    }
    case 'blue_crab': {
      const struggle = times(10, (i) => chitin(i * 0.035 + Math.random() * 0.02, around(2100, 0.25), around(0.6 - i * 0.04, 0.3)))
      knock(mixer, struggle.flat(), 0.32)
      return chime(mixer, [NOTE.C5, NOTE.F5], { peak: 0.18, gap: 0.1, delay: 0.36 })
    }
    case 'king_crab':
      knock(mixer, [...thunk(0, 190, 1), ...thunk(0.16, 230, 0.7), ...thunk(0.27, 210, 0.4)], 0.5)
      return chime(mixer, [NOTE.F4, NOTE.A4, NOTE.C5, NOTE.F5, NOTE.A5, NOTE.C6], { peak: 0.155, gap: 0.09, delay: 0.38 })
  }
}

/** Càng cua kẹp: tách một cú rồi người giật, giữ dưới 3 kHz cho khỏi chói tai. */
export function hurt(mixer: Mixer) {
  const { ctx, direct } = mixer
  knock(mixer, [...thunk(0, 850, 1), { at: 0.018, frequency: 1700, ring: 0.004, level: 0.7 }], 0.31)
  tone(ctx, direct, { frequency: 170, to: 50, peak: 0.5, attack: 0.006, release: 0.32, delay: 0.03 })
  tone(ctx, direct, { frequency: 340, to: 110, type: 'triangle', peak: 0.3, attack: 0.006, release: 0.18, delay: 0.03 })
}

/** Tiền về: 50 nghìn là hai đồng xu, 20 triệu là một tràng xu, xấp tiền giấy rồi hợp âm. */
export function sold(mixer: Mixer, amount: number) {
  const { ctx, world, direct, noise } = mixer
  const size = Math.min(1, Math.max(0, (Math.log10(Math.max(1, amount)) - 4) / 3.3))
  const coins = 1 + Math.round(10 * size ** 1.5)
  times(coins, (i) =>
    play(mixer, 'coin', { out: world, volume: around(0.92 - 0.52 * size, 0.15), rate: around(1 + 0.3 * (i / coins), 0.08), delay: i * around(0.1, 0.25) }),
  )
  times(Math.round(3 * size), (i) =>
    hiss(ctx, world, { noise, from: 2200, to: 4200, q: 0.8, peak: 0.1, attack: 0.03, release: 0.06, delay: 0.1 + i * 0.13 }),
  )
  const chord = [NOTE.C5, NOTE.F4, NOTE.A4, NOTE.F5].slice(0, Math.round(4 * size))
  chord.forEach((frequency) =>
    tone(ctx, direct, { frequency, type: 'triangle', peak: 0.09, attack: 0.02, release: 0.5 + size, delay: coins * 0.1 }),
  )
}

/** Mua đồ mới: bốn nốt đi lên, nốt cuối có bè đỡ. */
export function upgraded(mixer: Mixer) {
  const { ctx, direct } = mixer
  chime(mixer, [NOTE.C5, NOTE.F5, NOTE.G5, NOTE.C6], { peak: 0.16, gap: 0.11, delay: 0 })
  for (const frequency of [NOTE.C4, NOTE.G4]) {
    tone(ctx, direct, { frequency, type: 'triangle', peak: 0.12, attack: 0.02, release: 1.1, delay: 0.33 })
  }
}
