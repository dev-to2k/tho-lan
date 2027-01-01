import { play, type Mixer } from './mixer.ts'
import { hiss, tone } from './synth.ts'

const INHALE = { from: 900, to: 2300, q: 1.8, peak: 0.4, attack: 0.25, release: 1.1 }

/** Tiếng thở có bình ở Vịnh Sương, còn ở rạn là nín thở nên chỉ nhả bọt. */
export function breathOut(mixer: Mixer, hasTank: boolean) {
  const { ctx, direct, noise } = mixer
  play(mixer, 'bubbles', { out: direct, volume: hasTank ? 1 : 0.9, rate: hasTank ? 0.75 : 1, seconds: hasTank ? 2.2 : 1 })
  if (!hasTank) return
  hiss(ctx, direct, { noise, from: 420, to: 190, q: 0.8, peak: 0.5, attack: 0.15, release: 1.7 })
  // van hút hơi vào ngay sau khi thở ra, trước nhịp kế (nhịp game 4,2 giây)
  hiss(ctx, direct, { noise, ...INHALE, delay: 2.4 })
}

export function breathIn({ ctx, direct, noise }: Mixer) {
  hiss(ctx, direct, { noise, ...INHALE })
}

export function enterWater(mixer: Mixer) {
  play(mixer, 'splash-in', { out: mixer.direct, volume: 0.5, rate: 0.85 })
  play(mixer, 'bubbles', { out: mixer.direct, volume: 1, seconds: 1.8 })
}

export function exitWater(mixer: Mixer) {
  play(mixer, 'splash-out', { out: mixer.direct, volume: 0.45 })
  // há miệng lấy hơi
  hiss(mixer.ctx, mixer.direct, { noise: mixer.noise, from: 700, to: 1700, q: 1.2, peak: 0.28, attack: 0.3, release: 0.6 })
}

export function blackout(mixer: Mixer) {
  play(mixer, 'bubbles', { out: mixer.direct, volume: 1, rate: 0.5, seconds: 3.5 })
  tone(mixer.ctx, mixer.direct, { frequency: 110, to: 32, peak: 0.5, attack: 0.1, release: 3 })
}

/** Một nhịp tim. */
export function heartbeat(mixer: Mixer, isCritical: boolean) {
  play(mixer, 'heartbeat', { out: mixer.direct, volume: isCritical ? 0.95 : 0.55, rate: isCritical ? 1.5 : 1.15 })
}
