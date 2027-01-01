import type { ZoneId } from '../game/types.ts'
import { loop, type Mixer } from './mixer.ts'
import { crackleBuffer } from './synth.ts'

/** Nền dưới sâu: nước ầm trầm và rạn san hô lách tách. */
function startDeep(mixer: Mixer) {
  const { ctx, deep, noise } = mixer
  const rumble = ctx.createBiquadFilter()
  rumble.type = 'lowpass'
  rumble.frequency.value = 150
  const rumbleGain = ctx.createGain()
  rumbleGain.gain.value = 0.55
  rumble.connect(rumbleGain).connect(deep)
  loop(mixer, noise, rumble)

  // sóng trên đầu dồn qua rất chậm
  const swell = ctx.createOscillator()
  const swellDepth = ctx.createGain()
  swell.frequency.value = 0.09
  swellDepth.gain.value = 0.25
  swell.connect(swellDepth).connect(rumbleGain.gain)
  swell.start()

  const crackle = ctx.createBiquadFilter()
  crackle.type = 'bandpass'
  crackle.frequency.value = 3800
  crackle.Q.value = 0.6
  const crackleGain = ctx.createGain()
  crackleGain.gain.value = 0.22
  crackle.connect(crackleGain).connect(deep)
  loop(mixer, crackleBuffer(ctx), crackle)
}

function startWind(mixer: Mixer) {
  const { ctx, surface, noise } = mixer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 420
  filter.Q.value = 0.5
  const gain = ctx.createGain()
  gain.gain.value = 0.05
  filter.connect(gain).connect(surface)
  loop(mixer, noise, filter)
}

/** Gọi sau khi đã nạp xong các file tiếng. */
export function startAmbience(mixer: Mixer) {
  startDeep(mixer)
  startWind(mixer)
  if (mixer.samples.surface) loop(mixer, mixer.samples.surface, mixer.surface)

  /** Độ sâu (mét) khi đầu ở dưới nước, null khi trên mặt. Gọi khoảng 10 lần mỗi giây. */
  const setDepth = (depth: number | null, _zone: ZoneId) => {
    const now = mixer.ctx.currentTime
    const cutoff = depth === null ? 18000 : Math.max(260, 900 - depth * 35)
    mixer.filter.frequency.setTargetAtTime(cutoff, now, 0.08)
    mixer.surface.gain.setTargetAtTime(depth === null ? 0.8 : 0.35, now, 0.15)
    mixer.deep.gain.setTargetAtTime(depth === null ? 0 : 0.7, now, 0.2)
  }
  return { setDepth }
}
