import type { CatchItem } from '../game/types.ts'
import type { CareerZone } from '../game/career/types.ts'
import { createStore, onEvent } from '../game/store.ts'

/** id đổi mỗi lần để animation chạy lại. */
interface Toast {
  id: number
  item?: CatchItem
  text?: string
}

export type ShoreTab = 'sell' | 'gear' | 'treasures' | 'business' | 'chapters'

interface UiState {
  loading: number
  toast: Toast | null
  /** tiền vừa bán ở lần ghé thuyền này */
  lastSale: number | null
  confirmingNewGame: boolean
  /** thẻ đang mở và vùng đang chọn ở màn bến */
  shoreTab: ShoreTab
  shoreZone: CareerZone
  /** tốc độ vẽ đo trong lúc chơi, hiện ở màn tạm dừng */
  frameReport: string
}

const ui = createStore<UiState>({
  loading: 0,
  toast: null,
  lastSale: null,
  confirmingNewGame: false,
  shoreTab: 'sell',
  shoreZone: 'zone_reef',
  frameReport: '',
})

export const useUi = ui.useStore
export const setUi = ui.setState

/** 0..1, engine gọi trong lúc tải. */
export function setLoadingProgress(progress: number) {
  setUi({ loading: Math.min(1, Math.max(0, progress)) })
}

let toastId = 0

/** Một dòng nhắc ngắn phía trên giữa màn hình, tự mờ đi. */
export function showToast(text: string) {
  setUi({ toast: { id: ++toastId, text } })
}

onEvent((event) => {
  if (event.type === 'caught') setUi({ toast: { id: ++toastId, item: event.item } })
  if (event.type === 'escaped') showToast(event.reason)
  if (event.type === 'sold') setUi({ lastSale: event.amount })
})
