import { getDay } from '../game/day.ts'
import type { GameEvent, Phase } from '../game/types.ts'
import type { Place } from './ambience.ts'
import { boatRepaired, jobResult, jobTaken, newDay, openingScale, scaleStop, scaleTurn, sleep } from './day.ts'
import type { Mixer } from './mixer.ts'
import type { Opening } from './music.ts'
import { diveUnder, footstep } from './step.ts'

let stopScale: (() => void) | null = null

/** Nền đang nghe. `phase` là phase trước khi dừng, vì mở bảng trên bến cũng dừng game. */
export function placeOf(phase: Phase): Place {
  const { active, part, panel, near, isBack, settled } = getDay()
  if (phase === 'voyage') return 'voyage'
  if (phase === 'market' && !active) return 'market'
  if (phase !== 'shore' && phase !== 'market') return 'sea'
  if (panel === 'sleep' || (near === 'home' && isBack && settled)) return 'home'
  return part === 'morning' ? 'dawn' : 'dusk'
}

/** Đoạn nhạc mở màn theo việc đang làm của lượt đầu tiên, null khi đã qua. */
export function openingOf(phase: Phase): Opening | null {
  const { active, plan, job, carrying, isBack } = getDay()
  if (!active || phase !== 'shore' || plan.id !== 'job_day1' || isBack) return null
  if (carrying) return 'scale'
  return job ? 'wait' : 'walk'
}

/** Tiếng của những việc trên bến. */
export function onDayEvent(mixer: Mixer, event: GameEvent) {
  switch (event.type) {
    case 'step':
      return footstep(mixer, event.ground, event.isRunning)
    case 'scaleTurn':
      stopScale?.()
      stopScale = scaleTurn(mixer, event.seconds)
      return
    case 'scaleStop':
      stopScale?.()
      stopScale = null
      return scaleStop(mixer)
    case 'jobTaken':
      return jobTaken(mixer)
    case 'jobResult':
      return jobResult(mixer, event.isDone, event.hasBonus)
    case 'boatRepaired':
      return boatRepaired(mixer, event.part)
    case 'openingScale':
      return openingScale(mixer)
    case 'titleShown':
      return diveUnder(mixer)
    case 'sleep':
      return sleep(mixer)
    case 'newDay':
      return newDay(mixer)
  }
}
