import type { Mixer } from '../../../src/audio/mixer.ts'

export interface Cue {
  name: string
  /** tên tiếng Việt cho người nghe thử */
  label: string
  seconds: number
  play: (mixer: Mixer) => void
}
