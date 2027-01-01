import { boatRepaired, jobResult, jobTaken, newDay, openingScale, scaleStop, scaleTurn, sleep } from '../../../src/audio/day.ts'
import type { Mixer } from '../../../src/audio/mixer.ts'
import type { Cue } from './types.ts'
import { afterWarmUp } from './warmUp.ts'

/** Gọi `act` sau chừng này giây, như lúc game gọi giữa chừng. */
function later({ ctx }: Mixer, seconds: number, act: () => void) {
  const offline = ctx as OfflineAudioContext
  void offline.suspend(ctx.currentTime + seconds).then(() => {
    act()
    return offline.resume()
  })
}

const cues: Cue[] = [
  {
    name: 'can-kim-quay',
    label: 'Cân hàng: kim quay rồi dừng',
    seconds: 3,
    play: (m) => {
      const stop = scaleTurn(m, 2)
      later(m, 2, () => {
        stop()
        scaleStop(m)
      })
    },
  },
  { name: 'can-bo-qua', label: 'Cân hàng: bấm bỏ qua giữa chừng', seconds: 2, play: (m) => later(m, 0.8, scaleTurn(m, 2)) },
  { name: 'nhan-don', label: 'Nhận đơn ở bảng việc', seconds: 1.5, play: jobTaken },
  { name: 'xong-don', label: 'Xong đơn', seconds: 2, play: (m) => jobResult(m, true, false) },
  { name: 'xong-don-co-thuong', label: 'Xong đơn, có thưởng thêm', seconds: 2, play: (m) => jobResult(m, true, true) },
  { name: 'truot-don', label: 'Chưa xong đơn', seconds: 2, play: (m) => jobResult(m, false, false) },
  { name: 'sua-thuyen-1', label: 'Sửa thuyền lần 1: lật lên và trám', seconds: 4, play: (m) => boatRepaired(m, 1) },
  { name: 'sua-thuyen-2', label: 'Sửa thuyền lần 2: thay ván và sơn', seconds: 4, play: (m) => boatRepaired(m, 2) },
  { name: 'sua-thuyen-3', label: 'Sửa thuyền lần 3: gắn máy và hạ thủy', seconds: 4, play: (m) => boatRepaired(m, 3) },
  { name: 'mo-man-can', label: 'Mở màn: chiếc cân trong bóng tối', seconds: 4, play: openingScale },
  { name: 'di-ngu', label: 'Tắt đèn đi ngủ', seconds: 2.5, play: sleep },
  { name: 'sang-ngay-moi', label: 'Sáng ngày mới', seconds: 3, play: newDay },
]

export const dayCues = cues.map(afterWarmUp)
