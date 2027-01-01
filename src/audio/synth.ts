/** Các tiếng tự tổng hợp, nối vào `out`. Không giữ trạng thái. */

export function noiseBuffer(ctx: BaseAudioContext, seconds: number) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** Tôm gõ mõ trên rạn: hàng trăm tiếng tách rất ngắn, to nhỏ khác nhau. */
export function crackleBuffer(ctx: BaseAudioContext) {
  const seconds = 7
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let snap = 0; snap < seconds * 26; snap++) {
    const start = Math.floor(Math.random() * (data.length - 900))
    const loudness = 0.04 + 0.7 * Math.random() ** 5
    const decay = 40 + Math.random() * 90
    for (let i = 0; i < 800; i++) data[start + i] += (Math.random() * 2 - 1) * loudness * Math.exp(-i / decay)
  }
  return buffer
}

/** Vang mờ cho nhạc nền. */
export function reverbBuffer(ctx: BaseAudioContext) {
  const seconds = 4
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate)
  for (const channel of [0, 1]) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
  }
  return buffer
}

/** Gain lên rồi xuống, tự tắt sau attack + release. */
export function envelope(ctx: BaseAudioContext, peak: number, attack: number, release: number, at = ctx.currentTime) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + release)
  return gain
}

interface Hiss {
  noise: AudioBuffer
  from: number
  to: number
  q: number
  peak: number
  attack: number
  release: number
  delay?: number
}

/** Luồng hơi: nhiễu qua bộ lọc dải trượt tần số. */
export function hiss(ctx: BaseAudioContext, out: AudioNode, { noise, from, to, q, peak, attack, release, delay = 0 }: Hiss) {
  const at = ctx.currentTime + delay
  const length = attack + release
  const source = ctx.createBufferSource()
  source.buffer = noise
  source.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, at)
  filter.frequency.exponentialRampToValueAtTime(to, at + length)
  source.connect(filter).connect(envelope(ctx, peak, attack, release, at)).connect(out)
  source.start(at, Math.random())
  source.stop(at + length)
}

interface Tone {
  frequency: number
  to?: number
  type?: OscillatorType
  peak: number
  attack: number
  release: number
  delay?: number
}

export function tone(ctx: BaseAudioContext, out: AudioNode, options: Tone) {
  const { frequency, to = frequency, type = 'sine', peak, attack, release, delay = 0 } = options
  const at = ctx.currentTime + delay
  const end = at + attack + release
  const oscillator = ctx.createOscillator()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  oscillator.frequency.exponentialRampToValueAtTime(to, end)
  oscillator.connect(envelope(ctx, peak, attack, release, at)).connect(out)
  oscillator.start(at)
  oscillator.stop(end)
}
