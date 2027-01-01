import { startAmbience } from '../../../src/audio/ambience.ts'
import type { ZoneId } from '../../../src/game/types.ts'
import type { Cue } from './types.ts'

const at = (name: string, label: string, depth: number | null, zone: ZoneId): Cue => ({
  name,
  label,
  seconds: 12,
  play: (mixer) => startAmbience(mixer).setDepth(depth, zone),
})

export const ambienceCues = [
  at('nen-mat-nuoc', 'Trên mặt nước, cạnh thuyền', null, 'zone_reef'),
  at('nen-ran-2m', 'Dưới rạn, sâu 2 m', 2, 'zone_reef'),
  at('nen-ran-10m', 'Dưới rạn, sâu 10 m', 10, 'zone_reef'),
  at('nen-vinh-suong-25m', 'Vịnh Sương, sâu 25 m', 25, 'zone_fjord'),
]
