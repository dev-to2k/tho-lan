import { startAmbience } from '../../../src/audio/ambience.ts'
import { diveUnder, footstep, type Ground } from '../../../src/audio/step.ts'
import type { Cue } from './types.ts'
import { afterWarmUp } from './warmUp.ts'

const SECONDS = 6

/** Nhiều bước đều nhịp như trong game: đi 2 bước, chạy 3 bước mỗi giây. */
const walk = (name: string, label: string, ground: Ground, isRunning = false): Cue => ({
  name,
  label,
  seconds: SECONDS,
  play: (mixer) => {
    const ctx = mixer.ctx as OfflineAudioContext
    const begin = ctx.currentTime
    const perSecond = isRunning ? 3 : 2
    footstep(mixer, ground, isRunning)
    for (let step = 1; step < (SECONDS - 0.5) * perSecond; step++) {
      void ctx.suspend(begin + step / perSecond).then(() => {
        footstep(mixer, ground, isRunning)
        return ctx.resume()
      })
    }
  },
})

/** Chồng lên nền bến 5 giờ sáng để nghe bước chân có nhô lên không. */
const atDawn = (cue: Cue): Cue => ({
  ...cue,
  name: `${cue.name}-ben-sang`,
  label: `${cue.label}, bến lúc 5 giờ sáng`,
  play: (mixer) => {
    startAmbience(mixer).setPlace('dawn')
    cue.play(mixer)
  },
})

const onWood = walk('buoc-cau-go', 'Đi chân trần trên cầu gỗ', 'wood')
const inShallows = walk('loi-nuoc-nong', 'Lội nước nông', 'wade')

const cues: Cue[] = [
  onWood,
  walk('chay-cau-go', 'Chạy trên cầu gỗ', 'wood', true),
  walk('buoc-cat', 'Đi trên cát ẩm', 'sand'),
  inShallows,
  atDawn(onWood),
  atDawn(inShallows),
  { name: 'chui-xuong', label: 'Chúi xuống nước lần đầu', seconds: 4, play: diveUnder },
]

export const stepCues = cues.map(afterWarmUp)
