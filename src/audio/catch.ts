import type { SpeciesId } from '../game/types.ts'
import { play, type Mixer } from './mixer.ts'
import { hiss, tone } from './synth.ts'

function clicks({ ctx, direct }: Mixer, count: number, frequency: number, peak: number) {
  for (let i = 0; i < count; i++) {
    const delay = i * 0.055 + Math.random() * 0.02
    tone(ctx, direct, { frequency, to: frequency * 0.6, type: 'square', peak, attack: 0.002, release: 0.025, delay })
  }
}

export function poke({ ctx, direct }: Mixer) {
  tone(ctx, direct, { frequency: 260, to: 90, type: 'triangle', peak: 0.3, attack: 0.004, release: 0.11 })
}

/** Con vật vừa giật mình (độ cảnh giác qua 0,5). */
export function alarmed(mixer: Mixer) {
  clicks(mixer, 7, 1900, 0.05)
}

/** Một cụm lách cách khi con vật đang căng; alert 0..1, càng gần 1 càng dồn và to. */
export function rattle(mixer: Mixer, alert: number) {
  clicks(mixer, 2, 1900, 0.05 * alert)
}

export function escaped(mixer: Mixer, _species: SpeciesId) {
  const { ctx, direct, noise } = mixer
  play(mixer, 'bubbles', { out: direct, volume: 0.8, rate: 1.4, seconds: 0.7 })
  hiss(ctx, direct, { noise, from: 300, to: 1400, q: 0.9, peak: 0.25, attack: 0.03, release: 0.35 })
}

export function caught(mixer: Mixer, _species: SpeciesId) {
  const { ctx, direct } = mixer
  play(mixer, 'bubble', { out: direct, volume: 0.45 })
  tone(ctx, direct, { frequency: 523, peak: 0.07, attack: 0.01, release: 0.5, delay: 0.1 })
  tone(ctx, direct, { frequency: 784, peak: 0.07, attack: 0.01, release: 0.9, delay: 0.22 })
}

export function hurt(mixer: Mixer) {
  clicks(mixer, 2, 700, 0.16)
  tone(mixer.ctx, mixer.direct, { frequency: 130, to: 45, peak: 0.6, attack: 0.005, release: 0.35 })
}

export function sold(mixer: Mixer, _amount: number) {
  play(mixer, 'coin', { out: mixer.world, volume: 0.5 })
  play(mixer, 'coin', { out: mixer.world, volume: 0.3, rate: 1.25 })
}

export function upgraded({ ctx, direct }: Mixer) {
  ;[392, 523, 587, 784].forEach((frequency, i) =>
    tone(ctx, direct, { frequency, type: 'triangle', peak: 0.1, attack: 0.01, release: 0.9, delay: i * 0.11 }),
  )
}
