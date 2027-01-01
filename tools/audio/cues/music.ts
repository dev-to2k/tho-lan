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

type Music = ReturnType<typeof createMusic>

/** Gọi `step` mỗi nửa giây như game thật, rồi xếp lịch tiếp. */
function playLive(mixer: Mixer, seconds: number, step: (music: Music, time: number) => void) {
  const music = createMusic(mixer, SEED)
  const ctx = mixer.ctx as OfflineAudioContext
  const tick = (time: number) => {
    step(music, time)
    music.schedule(time + 1.5)
  }
  tick(0)
  for (let time = 0.5; time < seconds; time += 0.5) {
    void ctx.suspend(time).then(() => {
      tick(time)
      return ctx.resume()
    })
  }
}

const live = (name: string, label: string, seconds: number, step: (music: Music, time: number) => void): Cue => ({
  name,
  label,
  seconds,
  play: (mixer) => playLive(mixer, seconds, step),
})

export const musicCues: Cue[] = [
  cue('nhac-tren-thuyen', 'Nhạc trên thuyền và ở chợ', boat),
  cue('nhac-duoi-ran', 'Nhạc dưới rạn', reef),
  cue('nhac-vinh-suong', 'Nhạc ở Vịnh Sương', fjord),
  live('nhac-cang-thang', 'Nhạc lúc con vật sắp chạy', SECONDS, (music, time) => music.setMood({ ...reef, alert: alertAt(time) })),
  live('nhac-mo-man', 'Nhạc mở màn: mặt cân, nhận việc, ra bãi', SECONDS, (music, time) => {
    if (time === 0) music.playOpening('scale')
    if (time === 10) music.playOpening('walk')
    if (time === 26) music.playOpening('wait')
    music.setMood(boat, 'dawn')
  }),
  live('nhac-ten-game', 'Nhạc lúc hiện tên game, rồi tan sang nhạc rạn', 14, (music, time) => {
    music.setMood(reef)
    if (time === 0) music.playTitle()
  }),
  live('nhac-ben-sang', 'Nhạc bến buổi sáng', 20, (music) => music.setMood(boat, 'dawn')),
  live('nhac-nha-buoi-toi', 'Nhạc buổi tối ở nhà với Mây', 20, (music) => music.setMood(boat, 'home')),
]
