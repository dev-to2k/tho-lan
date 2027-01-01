import type { Mixer } from '../../../src/audio/mixer.ts'
import { createMusic } from '../../../src/audio/music.ts'
import type { Cue } from './types.ts'

const SECONDS = 40
/** Cố định để lần dựng nào cũng ra cùng một bản */
const SEED = 7

const boat = { phase: 'surface', zone: 'zone_reef', alert: null, oxygen: 60, oxygenMax: 60 } as const
const reef = { ...boat, phase: 'diving' } as const
const fjord = { ...reef, zone: 'zone_fjord' } as const

const cue = (name: string, label: string, mood: typeof boat | typeof reef | typeof fjord): Cue => ({
  name,
  label,
  seconds: SECONDS,
  play: (mixer) => {
    const music = createMusic(mixer, SEED)
    music.setMood(mood)
    music.schedule(SECONDS)
  },
})

/** Độ cảnh giác tăng từ giây 6, căng nhất ở giây 18 đến 26, rồi con vật hết sợ. */
const alertAt = (time: number) => Math.min(1, Math.max(0, (time - 6) / 12), Math.max(0, (32 - time) / 6))

function playTension(mixer: Mixer) {
  const music = createMusic(mixer, SEED)
  const ctx = mixer.ctx as OfflineAudioContext
  const step = (time: number) => {
    music.setMood({ ...reef, alert: alertAt(time) })
    music.schedule(time + 1.5)
  }
  step(0)
  for (let time = 0.5; time < SECONDS; time += 0.5) {
    void ctx.suspend(time).then(() => {
      step(time)
      return ctx.resume()
    })
  }
}

export const musicCues: Cue[] = [
  cue('nhac-tren-thuyen', 'Nhạc trên thuyền và ở chợ', boat),
  cue('nhac-duoi-ran', 'Nhạc dưới rạn', reef),
  cue('nhac-vinh-suong', 'Nhạc ở Vịnh Sương', fjord),
  { name: 'nhac-cang-thang', label: 'Nhạc lúc con vật sắp chạy', seconds: SECONDS, play: playTension },
]
