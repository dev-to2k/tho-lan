import type { Coach, TutorialStep } from './types.ts'
import { getView, say, setView } from './view.ts'

const isCoach = (id: string): id is Coach => id === 'sell' || id === 'buy' || id === 'next_day'

/** Bước làm nổi nút ở bờ, không hiện chữ */
export const isShoreStep = ({ id }: TutorialStep) => isCoach(id)

/** setView tự bỏ qua khi không có gì đổi. */
export function show(step: TutorialStep | null) {
  const coach = step && isCoach(step.id) ? step.id : null
  setView({ hint: coach ? null : step, coach })
}

/** Nhớ câu nào đã nói. Lấn vào lời người khác thì bỏ luôn câu này, chữ nhắc đã đủ. */
export function createVoice() {
  let current: string | null = null
  const voiced = new Set<string>()
  return (step: TutorialStep | null) => {
    const id = step?.id ?? null
    if (id === current) return
    current = id
    if (!step?.voice || voiced.has(step.id)) return
    voiced.add(step.id)
    if (getView().subtitles.length === 0) say([{ speaker: step.speaker ?? 'npc_tu', text: step.voice }])
  }
}
