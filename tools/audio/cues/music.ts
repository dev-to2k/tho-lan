import { startMusic } from '../../../src/audio/music.ts'
import type { Cue } from './types.ts'

export const musicCues: Cue[] = [{ name: 'nhac-nen', label: 'Nhạc nền', seconds: 40, play: (m) => void startMusic(m) }]
