import type { BizId, ChapterId, GearGroup } from '../game/career/types.ts'
import { around, chime, chitin, knock, thunk, times, type Hit } from './catch.ts'
import type { Mixer } from './mixer.ts'
import { hiss, tone } from './synth.ts'

/** Ngũ cung C D F G A, từ C4 lên F6 */
const SCALE = [262, 294, 349, 392, 440, 523, 587, 698, 784, 880, 1047, 1175, 1397]
const [C4, , F4, G4, A4, C5, D5, F5, G5, A5, C6] = SCALE
const C3 = C4 / 2
const F3 = F4 / 2

/** Cơ sở làm ăn trên mặt nước; còn lại là nhà xưởng, cửa tiệm trên bờ */
const AT_SEA: BizId[] = ['biz_diver', 'biz_cage', 'biz_fleet']

/** Chặng mở sau khi mua, nên chờ tiếng mua xong phần đầu */
const CHAPTER_DELAY = 0.5

/** Kim loại: nhiều họa âm lệch nhau, ngân lâu hơn gỗ và đá. */
function metal(at: number, frequency: number, ring: number, level: number): Hit[] {
  return [1, 2.63, 4.9].map((ratio, i) => ({ at, frequency: frequency * ratio, ring: ring / (i + 1), level: level / (i + 1) }))
}

function chord({ ctx, direct }: Mixer, notes: number[], { peak, release, delay }: { peak: number; release: number; delay: number }) {
  for (const frequency of notes) {
    tone(ctx, direct, { frequency, type: 'triangle', peak, attack: 0.03, release, delay })
  }
}

/** Nước vỗ mạn thuyền. */
function lap({ ctx, direct, noise }: Mixer, delay: number) {
  hiss(ctx, direct, { noise, from: 500, to: 1100, q: 0.8, peak: 0.25, attack: 0.1, release: 0.3, delay })
}

/** Tiếng chất liệu của từng nhóm đồ, gói trong khoảng 0,4 giây. */
function material(mixer: Mixer, group: GearGroup) {
  const { ctx, direct, noise } = mixer
  switch (group) {
    case 'tank':
      knock(mixer, [...metal(0, 520, 0.05, 1), ...metal(0.09, 610, 0.03, 0.4)], 0.35)
      return hiss(ctx, direct, { noise, from: 5200, to: 3000, q: 0.9, peak: 0.16, attack: 0.02, release: 0.26, delay: 0.14 })
    case 'suit':
      times(2, (i) => hiss(ctx, direct, { noise, from: 700, to: 1300, q: 0.9, peak: 0.35, attack: 0.05, release: 0.08, delay: i * 0.11 }))
      // Răng khóa kéo: các tiếng tách sát nhau, cao dần.
      return knock(mixer, times(24, (i) => chitin(0.22 + i * 0.008, 1700 + i * 70, around(0.8, 0.2))).flat(), 0.16)
    case 'bag':
      times(3, (i) => hiss(ctx, direct, { noise, from: around(2400, 0.2), to: 1500, q: 0.7, peak: 0.2, attack: 0.03, release: 0.08, delay: i * 0.09 }))
      return knock(mixer, [...times(9, () => chitin(Math.random() * 0.28, around(1500, 0.3), around(0.4, 0.5))).flat(), ...thunk(0.3, 340, 1)], 0.35)
    case 'fins':
      knock(mixer, [0, 0.16].flatMap((at) => [{ at, frequency: 330, ring: 0.012, level: 1 }, { at, frequency: 900, ring: 0.005, level: 0.8 }]), 0.4)
      return times(2, (i) => hiss(ctx, direct, { noise, from: 1600, to: 500, q: 0.7, peak: 0.35, attack: 0.004, release: 0.07, delay: i * 0.16 }))
    case 'tool':
      return knock(mixer, [...metal(0, 1250, 0.006, 0.7), ...metal(0.1, 1600, 0.01, 1)], 0.3)
    case 'boat':
      knock(mixer, [...thunk(0, 210, 1), ...thunk(0.15, 250, 0.6)], 0.45)
      return lap(mixer, 0.12)
  }
}

/** Mua một món đồ: tiếng chất liệu trước, rồi cùng một chuông "đã mua" cho mọi nhóm. */
export function buyGear(mixer: Mixer, group: GearGroup) {
  material(mixer, group)
  chime(mixer, [G5, C6], { peak: 0.175, gap: 0.1, delay: 0.42 })
}

/** Cửa cuốn kéo lên, nhanh dần, rồi chạm đỉnh. */
function shutter(): Hit[] {
  const slats = times(18, (i) => metal(0.55 * (i / 18) ** 0.8, around(700 + i * 25, 0.08), 0.007, around(0.5, 0.2)))
  return [...slats.flat(), ...thunk(0.57, 300, 1)]
}

/** Cấp 1 là khai trương; cấp sau chỉ một nhịp đi lên, cao dần rồi dừng ở mức trần. */
export function openBusiness(mixer: Mixer, id: BizId, level: number) {
  const isAtSea = AT_SEA.includes(id)
  if (level > 1) {
    const step = Math.min(level - 2, 5)
    knock(mixer, isAtSea ? thunk(0, 240, 1) : metal(0, 600, 0.02, 1), 0.35)
    return chime(mixer, [SCALE[4 + step], SCALE[5 + step], SCALE[7 + step]], { peak: 0.17, gap: 0.09, delay: 0.08 })
  }
  const work = isAtSea ? [0, 0.17, 0.34].flatMap((at) => thunk(at, around(230, 0.1), 1 - at)) : shutter()
  knock(mixer, [...work, ...metal(0.7, C6 * 2, 0.12, 0.5)], 0.4)
  if (isAtSea) lap(mixer, 0.2)
  chime(mixer, [C5, F5, A5], { peak: 0.13, gap: 0.1, delay: 0.72 })
  chord(mixer, [F3, C4, F4, A4], { peak: 0.1, release: 1.4, delay: 0.92 })
}

/** Trả nợ: đếm tiền giấy, đóng dấu; hết nợ thì thêm một hợp âm nhẹ người. */
export function payDebt(mixer: Mixer, isCleared: boolean) {
  const { ctx, direct, noise } = mixer
  times(6, (i) =>
    hiss(ctx, direct, { noise, from: around(2600, 0.15), to: 4200, q: 0.8, peak: 0.36, attack: 0.02, release: 0.045, delay: i * around(0.085, 0.06) }),
  )
  knock(mixer, thunk(0.64, 260, 1), 0.42)
  tone(ctx, direct, { frequency: 150, to: 70, peak: 0.4, attack: 0.005, release: 0.14, delay: 0.64 })
  if (!isCleared) return
  chime(mixer, [G4, A4], { peak: 0.13, gap: 0.2, delay: 0.95 })
  chord(mixer, [F3, C4, F4, A4, C5], { peak: 0.11, release: 1.9, delay: 1.35 })
}

/** Lên chặng: kèn mừng dài và dày dần; ch7 (một tỷ đô) có thêm đoạn kết lớn. */
export function chapterUp(mixer: Mixer, chapter: ChapterId) {
  const { ctx, direct, noise } = mixer
  const rank = Math.max(1, Number(chapter.slice(2)))
  const isLast = rank === 7
  const melody = [C5, F5, A5, G5, A5, C6, F5 * 2].slice(0, rank + 2)
  const gap = 0.14
  const landing = CHAPTER_DELAY + (melody.length - 1) * gap
  chime(mixer, melody, { peak: 0.18 + rank * 0.004, gap, delay: CHAPTER_DELAY })
  chord(mixer, [F4, C4, A4, F3, C5].slice(0, rank + 1), { peak: 0.11 + rank * 0.003, release: 0.8 + rank * 0.15, delay: landing })
  const drum = thunk(landing, 130, 1)
  if (!isLast) return knock(mixer, drum, 0.1 + rank * 0.05)

  const finale = landing + 0.95
  const peak = finale + 0.54
  chime(mixer, [D5, G5, C6], { peak: 0.2, gap: 0.18, delay: finale })
  chord(mixer, [C3, G4, C5, C4, G5], { peak: 0.17, release: 1.9, delay: peak })
  hiss(ctx, direct, { noise, from: 3000, to: 8000, q: 0.7, peak: 0.12, attack: 0.5, release: 1.2, delay: finale })
  knock(mixer, [...drum, ...[0, 0.18, 0.36, 0.54].flatMap((at) => thunk(finale + at, 130, 0.6 + at * 0.7))], 0.5)
}
