import { startAmbience, type Place } from '../../../src/audio/ambience.ts'
import { breathOut, exitWater } from '../../../src/audio/breath.ts'
import { alarmed, caught, escaped, rattle, sold } from '../../../src/audio/catch.ts'
import { jobResult, jobTaken, newDay, openingScale, scaleStop, scaleTurn, sleep } from '../../../src/audio/day.ts'
import type { Mixer } from '../../../src/audio/mixer.ts'
import { createMusic, type Mood } from '../../../src/audio/music.ts'
import { buyGear } from '../../../src/audio/shore.ts'
import { diveUnder, footstep, type Ground } from '../../../src/audio/step.ts'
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

const DAY_SECONDS = 78
const TICK = 0.25

/** Trọn ngày đầu dồn lại: mở màn, đi bến, lặn, cân hàng, mua kính, về nhà, sáng hôm sau. */
function firstDay(mixer: Mixer) {
  const ambience = startAmbience(mixer)
  const music = createMusic(mixer, 7)
  const mood: Mood = { phase: 'surface', zone: 'zone_reef', alert: null, oxygen: 30, oxygenMax: 30 }
  const goTo = (place: Place) => {
    ambience.setDepth(null, 'zone_reef')
    ambience.setPlace(place)
    music.setMood(mood, place)
  }
  let stopScale = () => {}
  const stop = () => {
    stopScale()
    scaleStop(mixer)
  }

  const timeline: [number, () => void][] = [
    [0, () => { goTo('dawn'); music.playOpening('scale') }],
    [0.5, () => openingScale(mixer)],
    [5, () => music.playOpening('walk')],
    [10.5, () => { stopScale = scaleTurn(mixer, 1.5) }],
    [12, stop],
    [16.5, () => jobTaken(mixer)],
    [18, () => music.playOpening('wait')],
    [26, () => {
      diveUnder(mixer)
      music.playTitle()
      ambience.setPlace('sea')
      ambience.setDepth(2, 'zone_reef')
      music.setMood({ ...mood, phase: 'diving' }, 'sea')
    }],
    [37, () => caught(mixer, 'top_shell')],
    [40, () => caught(mixer, 'top_shell')],
    [43, () => { exitWater(mixer); goTo('dusk') }],
    [46, () => { stopScale = scaleTurn(mixer, 2) }],
    [48, stop],
    [48.5, () => sold(mixer, 150_000)],
    [50.5, () => jobResult(mixer, true, false)],
    [53.5, () => buyGear(mixer, 'mask')],
    [60, () => goTo('home')],
    [69, () => sleep(mixer)],
    [72, () => { goTo('dawn'); newDay(mixer) }],
  ]
  const walks: [number, number, Ground][] = [[5.5, 10, 'wood'], [13.5, 16, 'wood'], [18, 22, 'sand'], [22, 25.5, 'wade'], [55.5, 59, 'wood']]

  const tick = (second: number) => {
    timeline.filter(([when]) => when === second).forEach(([, run]) => run())
    const walk = walks.find(([from, to]) => second >= from && second < to && second % 0.5 === 0)
    if (walk) footstep(mixer, walk[2], false)
    music.schedule(second + 1.2)
  }
  tick(0)
  for (let second = TICK; second < DAY_SECONDS; second += TICK) at(mixer, second, () => tick(second))
}

export const sceneCues: Cue[] = [
  { name: 'canh-ngay-dau', label: 'Trọn ngày đầu dồn trong hơn một phút', seconds: DAY_SECONDS, play: firstDay },
  { name: 'canh-ap-sat-tom', label: 'Áp sát con tôm cho tới khi nó chạy', seconds: 13, play: stalkLobster },
  { name: 'canh-vinh-suong', label: 'Thở bình hơi trong Vịnh Sương', seconds: 15, play: breatheInFjord },
]
