import type { Cue } from './types.ts'

const WARM_UP = 0.5

/** Bộ giới hạn của Chromium ghì tiếng trong lúc mới chạy, nên chờ nó ổn định rồi mới phát như trong game. */
export function afterWarmUp(cue: Cue): Cue {
  const play: Cue['play'] = (mixer) => {
    const ctx = mixer.ctx as OfflineAudioContext
    void ctx.suspend(WARM_UP).then(() => {
      cue.play(mixer)
      return ctx.resume()
    })
  }
  return { ...cue, seconds: cue.seconds + WARM_UP, play }
}
