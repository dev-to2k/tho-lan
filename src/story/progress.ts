import { createStore } from '../game/store.ts'

const KEY = 'tho-lan.story'

interface StoryProgress {
  /** id cảnh đã phát */
  seen: string[]
  /** id cảnh đang chờ tới lượt phát ở bờ */
  queue: string[]
  /** chặng đang chơi, ch0 tới ch7 */
  chapter: string
  /** id bước hướng dẫn đã xong */
  tutorialDone: string[]
}

const FRESH: StoryProgress = { seen: [], queue: [], chapter: 'ch0', tutorialDone: [] }

const progress = createStore<StoryProgress>(FRESH)

export const getProgress = progress.getState
export const useProgress = progress.useStore

export function setProgress(partial: Partial<StoryProgress>) {
  progress.setState(partial)
  try {
    localStorage.setItem(KEY, JSON.stringify(getProgress()))
  } catch {
    // Trình duyệt chặn lưu: tiến độ chỉ sống trong phiên này.
  }
}

export const resetProgress = () => setProgress(FRESH)

const isIdList = (value: unknown) => Array.isArray(value) && value.every((id) => typeof id === 'string')

/** Trả về false khi chưa có hoặc hỏng, lúc đó tiến độ là ván mới. */
export function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoryProgress | null
    if (!data || typeof data.chapter !== 'string') return false
    if (![data.seen, data.queue, data.tutorialDone].every(isIdList)) return false
    progress.setState({ seen: data.seen, queue: data.queue, chapter: data.chapter, tutorialDone: data.tutorialDone })
    return true
  } catch {
    return false
  }
}
