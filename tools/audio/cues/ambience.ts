import { startAmbience, type Place } from '../../../src/audio/ambience.ts'
import type { ZoneId } from '../../../src/game/types.ts'
import type { Cue } from './types.ts'

const at = (name: string, label: string, depth: number | null, zone: ZoneId): Cue => ({
  name,
  label,
  seconds: 30,
  play: (mixer) => startAmbience(mixer).setDepth(depth, zone),
})

const ashore = (name: string, label: string, place: Place): Cue => ({
  name,
  label,
  seconds: 12,
  play: (mixer) => startAmbience(mixer).setPlace(place),
})

/** Trên mặt 4 giây, nhảy xuống, chìm dần tới 12 m, rồi ngoi vọt lên ở giây 18. */
const dive: Cue = {
  name: 'nen-lan-xuong',
  label: 'Nhảy xuống nước, lặn tới 12 m rồi lên lại',
  seconds: 22,
  play: (mixer) => {
    const ctx = mixer.ctx as OfflineAudioContext
    const { setDepth } = startAmbience(mixer)
    setDepth(null, 'zone_reef')
    // game gọi 10 lần mỗi giây, ở đây dừng bản dựng đúng nhịp đó
    for (let tick = 40; tick < 210; tick++) {
      void ctx.suspend(tick / 10).then(() => {
        setDepth(tick < 180 ? Math.min(12, (tick - 40) / 10) : null, 'zone_reef')
        return ctx.resume()
      })
    }
  },
}

/** Cập bến từ đầu, giây 20 thì rời bến ra khơi. */
const dock: Cue = {
  name: 'nen-ben-ca',
  label: 'Bến cá, 4 giây cuối rời bến ra khơi',
  seconds: 24,
  play: (mixer) => {
    const ctx = mixer.ctx as OfflineAudioContext
    const { setPlace } = startAmbience(mixer)
    setPlace('market')
    void ctx.suspend(20).then(() => {
      setPlace('sea')
      return ctx.resume()
    })
  },
}

export const ambienceCues = [
  at('nen-mat-nuoc', 'Trên mặt nước, cạnh thuyền', null, 'zone_reef'),
  at('nen-ran-2m', 'Dưới rạn, sâu 2 m', 2, 'zone_reef'),
  at('nen-ran-10m', 'Dưới rạn, sâu 10 m', 10, 'zone_reef'),
  at('nen-vinh-suong-25m', 'Vịnh Sương, sâu 25 m', 25, 'zone_fjord'),
  at('nen-hon-may-10m', 'Vách Hòn Mây, sâu 10 m', 10, 'zone_wall'),
  at('nen-hon-may-22m', 'Vách Hòn Mây, sâu 22 m', 22, 'zone_wall'),
  dock,
  ashore('nen-ben-5h-sang', 'Bến Gành Rạn lúc 5 giờ sáng', 'dawn'),
  ashore('nen-ben-chieu', 'Chiều về bến', 'dusk'),
  ashore('nen-thuyen-chay', 'Ghe máy chạy ra khơi', 'voyage'),
  ashore('nen-nha-buoi-toi', 'Buổi tối ở nhà lá', 'home'),
  dive,
]
