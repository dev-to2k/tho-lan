import { createStore } from '../game/store.ts'
import type { Coach, Line, Scene, TutorialStep } from './types.ts'

interface StoryView {
  /** cảnh đang chiếm màn hình, game dừng */
  scene: Scene | null
  lineIndex: number
  /** phụ đề khi đang lặn, chạy lần lượt, game không dừng. Câu đầu là câu đang hiện */
  subtitles: Line[]
  hint: Pick<TutorialStep, 'id' | 'hint' | 'hintTouch'> | null
  coach: Coach | null
}

const view = createStore<StoryView>({ scene: null, lineIndex: 0, subtitles: [], hint: null, coach: null })

export const getView = view.getState
export const setView = view.setState
export const useStoryView = view.useStore

/** Nối phụ đề vào cuối hàng. Giao diện gọi nextSubtitle khi câu đầu hiện đủ lâu. */
export function say(lines: Line[]) {
  setView({ subtitles: [...getView().subtitles, ...lines] })
}

/** Chen ngang: bỏ mọi câu đang chờ. */
export function interrupt(lines: Line[]) {
  setView({ subtitles: lines })
}

export function nextSubtitle() {
  setView({ subtitles: getView().subtitles.slice(1) })
}

/** Ai đang nói lúc này, trong cảnh hoặc trong phụ đề */
export function currentSpeaker() {
  const { scene, lineIndex, subtitles } = getView()
  const line = scene ? scene.lines[lineIndex] : subtitles[0]
  return line?.speaker ?? null
}
