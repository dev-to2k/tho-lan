import { envelope, noiseBuffer } from './synth.ts'

const SAMPLES = ['surface', 'bubbles', 'bubble', 'splash-in', 'splash-out', 'heartbeat', 'coin'] as const
type SampleName = (typeof SAMPLES)[number]

export const MASTER_VOLUME = 0.9

export type Mixer = ReturnType<typeof createMixer>

/** Trộn tiếng: world đi qua lọc trầm khi ở dưới nước, direct là tiếng trong mặt nạ và giao diện. */
export function createMixer(ctx: BaseAudioContext) {
  const master = ctx.createGain()
  master.gain.value = MASTER_VOLUME
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 8
  master.connect(limiter).connect(ctx.destination)

  const bus = (volume: number, target: AudioNode = master) => {
    const gain = ctx.createGain()
    gain.gain.value = volume
    gain.connect(target)
    return gain
  }
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 18000
  filter.connect(master)

  return {
    ctx,
    master,
    filter,
    world: bus(1, filter),
    direct: bus(1),
    surface: bus(0, filter),
    deep: bus(0),
    music: bus(0.5),
    noise: noiseBuffer(ctx, 4),
    samples: {} as Partial<Record<SampleName, AudioBuffer>>,
  }
}

async function loadSample({ ctx, samples }: Mixer, name: SampleName) {
  try {
    const response = await fetch(`./assets/audio/${name}.mp3`)
    samples[name] = await ctx.decodeAudioData(await response.arrayBuffer())
  } catch {
    // Thiếu một tiếng thì game vẫn chạy.
  }
}

export function loadSamples(mixer: Mixer) {
  return Promise.all(SAMPLES.map((name) => loadSample(mixer, name)))
}

interface PlayOptions {
  out: AudioNode
  volume: number
  rate?: number
  /** chỉ phát một đoạn ngẫu nhiên dài chừng này giây */
  seconds?: number
  delay?: number
}

export function play({ ctx, samples }: Mixer, name: SampleName, { out, volume, rate = 1, seconds, delay = 0 }: PlayOptions) {
  const buffer = samples[name]
  if (!buffer) return
  const at = ctx.currentTime + delay
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = rate
  const length = seconds ?? buffer.duration / rate
  const offset = seconds ? Math.random() * Math.max(0, buffer.duration - seconds * rate) : 0
  const gain = seconds ? envelope(ctx, volume, length * 0.15, length * 0.85, at) : ctx.createGain()
  if (!seconds) gain.gain.value = volume
  source.connect(gain).connect(out)
  source.start(at, offset, length * rate)
}

export function loop({ ctx }: Mixer, buffer: AudioBuffer, out: AudioNode) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(out)
  source.start()
}
