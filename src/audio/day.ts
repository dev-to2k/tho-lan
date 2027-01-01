import { around, chime, chitin, knock, thunk, times, type Hit } from './catch.ts'
import { play, type Mixer } from './mixer.ts'
import { chord, metal, SCALE } from './shore.ts'
import { hiss, tone } from './synth.ts'

const [C4, , F4, G4, A4, C5, , F5, G5, A5, C6] = SCALE
const F3 = F4 / 2

/** Số tiếng lách của kim trong một giây lúc quay đều */
const TICKS_PER_SECOND = 16

/** Móc sắt cọt kẹt: dính rồi trượt, nhịp thưa dần và cao độ trôi lên. */
function creak(at: number, seconds: number, frequency: number, level: number): Hit[] {
  const count = Math.round(seconds * 32)
  return times(count, (i) => {
    const turn = i / count
    const pitch = frequency * (1 + 0.35 * turn) * around(1, 0.03)
    const loudness = level * Math.sin(Math.PI * (turn + 0.5 / count))
    // Lấy hai họa âm đầu cho nhẹ máy, họa âm thứ ba không đáng kể.
    return metal(at + seconds * turn ** 1.3, pitch, 0.007, loudness).slice(0, 2)
  }).flat()
}

/** Kim quay đều 60% thời gian rồi chậm dần, tiếng lách cuối rơi đúng vào `seconds`. */
function needleTimes(seconds: number) {
  const count = Math.max(2, Math.round(seconds * 0.8 * TICKS_PER_SECOND))
  return times(count, (i) => {
    const travelled = (0.8 * (i + 1)) / count
    const slowing = Math.min(1, Math.max(0, (travelled - 0.6) / 0.2))
    return seconds * (Math.min(travelled, 0.6) + 0.4 * (1 - Math.sqrt(1 - slowing)))
  })
}

/** Kim chạm vạch: thân cân đục, mặt cân ngân ngắn. */
const needleStop = (at: number, frequency: number): Hit[] => [...metal(at, frequency, 0.045, 1), ...thunk(at, 380, 0.5)]

/** Búa đóng: mỗi nhát đinh lún thêm nên cao dần. */
const hammer = (at: number, count: number, frequency: number): Hit[] =>
  times(count, (i) => [...thunk(at + i * 0.15, frequency, 0.8), ...metal(at + i * 0.15, frequency * (3 + i * 0.35), 0.008, 0.4)]).flat()

/** Một vệt phấn trên bảng. */
const chalk = (at: number, seconds: number): Hit[] =>
  times(Math.round(seconds * 130), (i) => chitin(at + i / 130, around(2700, 0.15), around(0.3, 0.4))).flat()

/** Đặt giỏ lên cân, kim quay trong `seconds`. Trả về hàm dừng, gọi giữa chừng thì tắt êm. */
export function scaleTurn(mixer: Mixer, seconds: number): () => void {
  const { ctx, noise } = mixer
  const out = ctx.createGain()
  out.connect(mixer.direct)
  const ticks = needleTimes(seconds)
  // Tiền cộng dần: cứ bốn lách là một tiếng leng keng nhỏ, leo theo ngũ cung.
  const money = ticks.filter((_, i) => i % 4 === 3).map((at, i) => metal(at, SCALE[Math.min(5 + i, 12)] * 2, 0.03, 0.2))
  const hits = [thunk(0, 250, 1), creak(0.05, Math.min(0.5, seconds), 620, 0.3), ...money, ...ticks.map((at) => chitin(at, around(2100, 0.05), 0.5))]
  knock({ ...mixer, direct: out }, hits.flat(), 0.32)
  hiss(ctx, out, { noise, from: 1800, to: 900, q: 0.7, peak: 0.2, attack: 0.02, release: 0.14 })
  return () => {
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
  }
}

export function scaleStop(mixer: Mixer) {
  knock(mixer, needleStop(0, 1400), 0.42)
}

/** Giật tờ đơn khỏi bảng gỗ rồi gạch phấn hai nét. */
export function jobTaken(mixer: Mixer) {
  const { ctx, direct, noise } = mixer
  hiss(ctx, direct, { noise, from: 1800, to: 5200, q: 0.7, peak: 0.6, attack: 0.09, release: 0.05 })
  hiss(ctx, direct, { noise, from: 3200, to: 1800, q: 0.7, peak: 0.3, attack: 0.03, release: 0.12, delay: 0.16 })
  times(2, (i) => hiss(ctx, direct, { noise, from: 3300, to: 2600, q: 1.5, peak: 0.25, attack: 0.03, release: 0.12, delay: 0.42 + i * 0.2 }))
  knock(mixer, [...thunk(0.1, 420, 1), ...chalk(0.42, 0.13), ...chalk(0.62, 0.15)], 0.4)
}

/** Xong thì sáng, thưởng thêm thì thêm một nốt; trượt chỉ là quãng năm trống, không vui không buồn. */
export function jobResult(mixer: Mixer, isDone: boolean, hasBonus: boolean) {
  knock(mixer, thunk(0, 420, 1), 0.25)
  if (!isDone) return chime(mixer, [F4, C5], { peak: 0.14, gap: 0.14, delay: 0.08 })
  const notes = [C5, F5, A5]
  chime(mixer, hasBonus ? [...notes, C6] : notes, { peak: 0.17, gap: 0.11, delay: 0.08 })
  chord(mixer, [F4, A4], { peak: 0.1, release: 1, delay: 0.3 })
}

/** Ba lần góp sửa thuyền của cha, lần ba là hạ thủy nên trọn vẹn nhất. */
export function boatRepaired(mixer: Mixer, part: 1 | 2 | 3) {
  const { ctx, direct, noise } = mixer
  const rub = (from: number, to: number, peak: number, seconds: number, delay: number) =>
    hiss(ctx, direct, { noise, from, to, q: 0.9, peak, attack: seconds * 0.4, release: seconds * 0.6, delay })
  switch (part) {
    case 1: {
      const roll = [0, 0.2, 0.36, 0.48, 0.57].flatMap((at, i) => thunk(at, around(170 + i * 12, 0.05), 0.5 + i * 0.1))
      knock(mixer, [...creak(0, 0.5, 300, 0.3), ...roll, ...hammer(0.85, 4, 480)], 0.5)
      chime(mixer, [F4, A4, C5], { peak: 0.14, gap: 0.13, delay: 1.5 })
      return chord(mixer, [F3, C4], { peak: 0.11, release: 1.2, delay: 1.76 })
    }
    case 2:
      times(3, (i) => rub(i % 2 ? 2200 : 1400, i % 2 ? 1400 : 2400, 0.5, 0.17, i * 0.18))
      knock(mixer, hammer(0.62, 3, 430), 0.45)
      times(2, (i) => rub(3200, 2200, 0.22, 0.24, 1.1 + i * 0.26))
      chime(mixer, [F4, A4, C5, F5], { peak: 0.14, gap: 0.12, delay: 1.65 })
      return chord(mixer, [F3, C4, A4], { peak: 0.1, release: 1.3, delay: 2.01 })
    case 3: {
      times(2, (i) => rub(500, 1500, 0.35, 0.18, i * 0.32))
      const cough = [0.14, 0.2, 0.46].flatMap((at) => thunk(at, 100, 0.5))
      // Máy bắt: tiếng nổ dồn dần lên rồi lùi xa theo thuyền.
      const running = times(26, (i) => thunk(0.56 + 1.5 * (i / 26) ** 0.8, around(115, 0.06), (1 - i / 34) * around(0.8, 0.1)))
      knock(mixer, [...cough, ...running.flat()], 0.5)
      rub(400, 900, 0.35, 0.5, 0.85)
      play(mixer, 'splash-in', { out: direct, volume: 0.45, delay: 1.25 })
      chime(mixer, [G4, A4, C5, F5], { peak: 0.16, gap: 0.14, delay: 1.6 })
      return chord(mixer, [F3, C4, F4, A4, C5], { peak: 0.13, release: 1.4, delay: 2.02 })
    }
  }
}

/** Giây 0 của game: màn đen, cân nặng cọt kẹt, kim chậm dần rồi dừng ở 10 triệu. */
export function openingScale(mixer: Mixer) {
  const { ctx, direct } = mixer
  const ticks = needleTimes(2.5).flatMap((at) => chitin(0.8 + at, around(1700, 0.05), 0.35))
  const creaks = [...creak(0, 0.8, 340, 0.5), ...creak(1.3, 0.7, 400, 0.3), ...creak(2.5, 0.5, 370, 0.2)]
  knock(mixer, [...creaks, ...thunk(0.25, 170, 0.9), ...ticks, ...needleStop(3.3, 980)], 0.38)
  tone(ctx, direct, { frequency: 110, to: 70, peak: 0.25, attack: 0.02, release: 0.35, delay: 0.25 })
}

/** Vặn tắt đèn dầu, lửa phụt tắt, kéo chăn. */
export function sleep(mixer: Mixer) {
  const { ctx, direct, noise } = mixer
  knock(mixer, times(4, (i) => metal(i * 0.07, 900 - i * 60, 0.006, 0.9 - i * 0.1)).flat(), 0.2)
  hiss(ctx, direct, { noise, from: 1100, to: 250, q: 0.7, peak: 0.45, attack: 0.03, release: 0.22, delay: 0.32 })
  times(3, (i) => hiss(ctx, direct, { noise, from: around(1700, 0.2), to: 800, q: 0.6, peak: 0.3 - i * 0.07, attack: 0.14, release: 0.2, delay: 0.7 + i * 0.27 }))
  chime(mixer, [A4, F4], { peak: 0.08, gap: 0.3, delay: 0.75 })
}

/** Gà gáy xa: bốn tiếng ò ó o o, lọc mỏng và có tiếng vọng. */
function rooster({ ctx, direct }: Mixer) {
  const far = ctx.createBiquadFilter()
  far.type = 'bandpass'
  far.frequency.value = 1300
  const echo = ctx.createDelay(0.3)
  echo.delayTime.value = 0.27
  const fade = ctx.createGain()
  fade.gain.value = 0.3
  far.connect(direct)
  far.connect(echo).connect(fade).connect(direct)
  const crow = [
    { delay: 0, frequency: 520, to: 640, attack: 0.05, release: 0.12 },
    { delay: 0.19, frequency: 680, to: 800, attack: 0.05, release: 0.12 },
    { delay: 0.38, frequency: 860, to: 900, attack: 0.1, release: 0.2 },
    { delay: 0.64, frequency: 900, to: 600, attack: 0.2, release: 0.5 },
  ]
  for (const call of crow) tone(ctx, far, { ...call, type: 'sawtooth', peak: 0.2 })
}

export function newDay(mixer: Mixer) {
  rooster(mixer)
  chime(mixer, [C5, G5, A5], { peak: 0.13, gap: 0.16, delay: 1.3 })
}
