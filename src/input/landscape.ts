/**
 * Điện thoại luôn chơi khung ngang. Cầm dọc thì index.html xoay cả trang 90 độ theo chiều kim đồng hồ,
 * nên mọi chỗ cần cỡ màn hình hay tọa độ chạm phải hỏi ở đây thay vì đọc window.
 */
const isTurned = () => window.matchMedia('(pointer: coarse) and (orientation: portrait)').matches

export function screenSize() {
  const { innerWidth, innerHeight } = window
  if (isTurned()) return { width: innerHeight, height: innerWidth }
  return { width: innerWidth, height: innerHeight }
}

export function pointOnScreen({ clientX, clientY }: { clientX: number; clientY: number }) {
  if (isTurned()) return { x: clientY, y: window.innerWidth - clientX }
  return { x: clientX, y: clientY }
}

/** Gọi trong lúc người chơi bấm nút. Bị từ chối (iPhone, khung nhúng) thì cách xoay trang ở trên vẫn lo được. */
export async function enterLandscape() {
  if (!window.matchMedia('(pointer: coarse)').matches) return
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    await (screen.orientation as ScreenOrientation & { lock(to: string): Promise<void> }).lock('landscape')
  } catch {
    // Không khóa được hướng thì thôi.
  }
}
