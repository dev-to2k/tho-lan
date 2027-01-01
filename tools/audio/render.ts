import { createMixer, loadSamples } from '../../src/audio/mixer.ts'
import { ambienceCues } from './cues/ambience.ts'
import { breathCues } from './cues/breath.ts'
import { catchCues } from './cues/catch.ts'
import { dayCues } from './cues/day.ts'
import { musicCues } from './cues/music.ts'
import { sceneCues } from './cues/scene.ts'
import { shoreCues } from './cues/shore.ts'
import { stepCues } from './cues/step.ts'

const RATE = 44100
const groups = { ambience: ambienceCues, breath: breathCues, catch: catchCues, music: musicCues, scene: sceneCues, shore: shoreCues, step: stepCues, day: dayCues }

/** Dựng một tiếng qua đúng bộ trộn của game, trả về mẫu float32 xen kẽ hai kênh dạng base64. */
async function render(cue: (typeof ambienceCues)[number]) {
  const ctx = new OfflineAudioContext(2, cue.seconds * RATE, RATE)
  const mixer = createMixer(ctx)
  await loadSamples(mixer)
  cue.play(mixer)
  const buffer = await ctx.startRendering()
  const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)]
  const floats = new Float32Array(left.length * 2)
  for (let i = 0; i < left.length; i++) {
    floats[i * 2] = left[i]
    floats[i * 2 + 1] = right[i]
  }
  const bytes = new Uint8Array(floats.buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}

Object.assign(window, { groups, render })
