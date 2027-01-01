import { blackout, breathOut, enterWater, exitWater, heartbeat } from '../../../src/audio/breath.ts'
import type { Cue } from './types.ts'
import { afterWarmUp } from './warmUp.ts'

const cues: Cue[] = [
  { name: 'tho-binh-hoi', label: 'Thở bằng bình hơi', seconds: 5, play: (m) => breathOut(m, true) },
  { name: 'nha-bot-nin-tho', label: 'Nín thở, nhả bọt', seconds: 3, play: (m) => breathOut(m, false) },
  { name: 'xuong-nuoc', label: 'Lao xuống nước', seconds: 4, play: enterWater },
  { name: 'len-mat-nuoc', label: 'Ngoi lên lấy hơi', seconds: 4, play: exitWater },
  { name: 'tim-dap-sap-het-hoi', label: 'Tim đập khi sắp hết hơi', seconds: 2, play: (m) => heartbeat(m, false) },
  { name: 'tim-dap-nguy-kich', label: 'Tim đập khi hết hơi tới nơi', seconds: 2, play: (m) => heartbeat(m, true) },
  { name: 'ngat', label: 'Ngất vì hết hơi', seconds: 5, play: blackout },
]

export const breathCues = cues.map(afterWarmUp)
