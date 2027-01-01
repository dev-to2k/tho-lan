import { reverbBuffer, tone } from './synth.ts'

/** Hò, xự, xang, xê, cống (Đô Rê Fa Sol La), quãng thấp cho nền và quãng cao cho tiếng gảy. */
const SCALE = [130.81, 146.83, 174.61, 196, 220]
const PAD_SECONDS = 11

const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)]

function pad(ctx: AudioContext, out: AudioNode) {
  const root = Math.floor(Math.random() * 3)
  const notes = [SCALE[root] / 2, SCALE[root + 1], SCALE[root + 2]]
  notes.forEach((frequency, index) => {
    const voice = { peak: 0.06, attack: 4.500, release: 8, delay: index * 0.7 }
    tone(ctx, out, { ...voice, frequency, type: 'triangle' })
    tone(ctx, out, { ...voice, frequency: frequency * 1.004, type: 'sine' })
  })
}

/** Một hai tiếng gảy thưa, nhấn dây trượt nhẹ như đàn bầu. */
function pluck(ctx: AudioContext, out: AudioNode) {
  const frequency = pick(SCALE) * 2
  const delay = 3 + Math.random() * 5
  tone(ctx, out, { frequency: frequency * 0.97, to: frequency, peak: 0.05, attack: 0.02, release: 3, delay })
  if (Math.random() < 0.5) return
  tone(ctx, out, { frequency: pick(SCALE) * 2, peak: 0.035, attack: 0.02, release: 3.500, delay: delay + 1.300 })
}

/** Nhạc nền tự sinh, chạy mãi. ctx bị suspend thì các nốt chờ theo. */
export function startMusic(ctx: AudioContext, out: AudioNode) {
  const reverb = ctx.createConvolver()
  reverb.buffer = reverbBuffer(ctx)
  reverb.connect(out)
  const play = () => {
    if (ctx.state !== 'running') return
    pad(ctx, reverb)
    pluck(ctx, reverb)
  }
  play()
  setInterval(play, PAD_SECONDS * 1000)
}
