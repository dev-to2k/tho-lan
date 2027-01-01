import type { GameState } from '../game/types.ts'
import type { Mixer } from './mixer.ts'
import { reverbBuffer, tone } from './synth.ts'

/** Hò, xự, xang, xê, cống (Đô Rê Fa Sol La), quãng thấp cho nền và quãng cao cho tiếng gảy. */
const SCALE = [130.81, 146.83, 174.61, 196, 220]
const PAD_SECONDS = 11

const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)]

function pad(ctx: BaseAudioContext, out: AudioNode) {
  const root = Math.floor(Math.random() * 3)
  const notes = [SCALE[root] / 2, SCALE[root + 1], SCALE[root + 2]]
  notes.forEach((frequency, index) => {
    const voice = { peak: 0.06, attack: 4.500, release: 8, delay: index * 0.7 }
    tone(ctx, out, { ...voice, frequency, type: 'triangle' })
    tone(ctx, out, { ...voice, frequency: frequency * 1.004, type: 'sine' })
  })
}

/** Một hai tiếng gảy thưa, nhấn dây trượt nhẹ như đàn bầu. */
function pluck(ctx: BaseAudioContext, out: AudioNode) {
  const frequency = pick(SCALE) * 2
  const delay = 3 + Math.random() * 5
  tone(ctx, out, { frequency: frequency * 0.97, to: frequency, peak: 0.05, attack: 0.02, release: 3, delay })
  if (Math.random() < 0.5) return
  tone(ctx, out, { frequency: pick(SCALE) * 2, peak: 0.035, attack: 0.02, release: 3.500, delay: delay + 1.300 })
}

/** Một câu nhạc dài PAD_SECONDS, xếp lịch ngay lúc gọi. */
export function phrase(ctx: BaseAudioContext, out: AudioNode) {
  pad(ctx, out)
  pluck(ctx, out)
}

/** Nhạc nền tự sinh, chạy mãi. ctx bị suspend thì các nốt chờ theo. */
export function startMusic({ ctx, music }: Mixer) {
  const reverb = ctx.createConvolver()
  reverb.buffer = reverbBuffer(ctx)
  reverb.connect(music)
  const play = () => {
    if (ctx.state === 'running') phrase(ctx, reverb)
  }
  play()
  setInterval(play, PAD_SECONDS * 1000)

  /** Đổi sắc thái theo tình huống. Gọi khoảng 10 lần mỗi giây. */
  const setMood = (_state: GameState) => {}
  return { setMood }
}
