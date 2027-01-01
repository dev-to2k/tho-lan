import { startAmbience } from '../../../src/audio/ambience.ts'
import { breathOut } from '../../../src/audio/breath.ts'
import { alarmed, escaped, rattle } from '../../../src/audio/catch.ts'
import type { Mixer } from '../../../src/audio/mixer.ts'
import type { Cue } from './types.ts'

/** Gọi `run` đúng giây thứ `second` trong bản dựng, giống lúc game đang chạy. */
function at({ ctx }: Mixer, second: number, run: () => void) {
  const offline = ctx as OfflineAudioContext
  void offline.suspend(second).then(() => {
    run()
    return offline.resume()
  })
}

function stalkLobster(mixer: Mixer) {
  startAmbience(mixer).setDepth(5, 'zone_reef')
  // cùng nhịp với followAlert trong audio.ts
  for (let second = 2, alert = 0.25; alert < 1; second += 1 - alert * 0.75, alert = 0.25 + (second - 2) * 0.09) {
    const level = alert
    at(mixer, second, () => rattle(mixer, level))
  }
  at(mixer, 4.8, () => alarmed(mixer))
  at(mixer, 10.6, () => escaped(mixer, 'green_lobster'))
}

function breatheInFjord(mixer: Mixer) {
  startAmbience(mixer).setDepth(20, 'zone_fjord')
  for (const second of [1.5, 5.7, 9.9]) at(mixer, second, () => breathOut(mixer, true))
}

export const sceneCues: Cue[] = [
  { name: 'canh-ap-sat-tom', label: 'Áp sát con tôm cho tới khi nó chạy', seconds: 13, play: stalkLobster },
  { name: 'canh-vinh-suong', label: 'Thở bình hơi trong Vịnh Sương', seconds: 15, play: breatheInFjord },
]
