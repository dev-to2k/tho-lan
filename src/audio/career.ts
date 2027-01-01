import type { BizId, CareerState } from '../game/career/types.ts'
import { GEAR } from '../game/career/rules.ts'
import { careerStore, isCareer } from '../game/save.ts'
import { getState, subscribe } from '../game/store.ts'
import type { Mixer } from './mixer.ts'
import { buyGear, chapterUp, openBusiness, payDebt } from './shore.ts'

const snapshot = () => {
  const { gear, biz, chapter } = careerStore.getState()
  return { gear, biz, chapter, debt: getState().debt, phase: getState().phase }
}

/** Mua sắm, làm ăn và lên chặng không có sự kiện riêng, nên so trạng thái trước và sau. */
export function followCareer(mixer: Mixer) {
  let before = snapshot()

  const playBiz = (biz: CareerState['biz']) => {
    const bought = (Object.keys(biz) as BizId[]).find((id) => biz[id] > before.biz[id])
    if (bought) openBusiness(mixer, bought, biz[bought])
  }

  const check = () => {
    const now = snapshot()
    // Nạp save hay vào ván mới đều diễn ra ở màn hình chính, lúc đó không phải là mua.
    const isPlaying = isCareer() && before.phase !== 'title' && now.phase !== 'title' && now.phase !== 'loading'
    if (isPlaying) {
      const gear = GEAR.find(({ id }) => now.gear.includes(id) && !before.gear.includes(id))
      if (gear) buyGear(mixer, gear.group)
      playBiz(now.biz)
      if (now.debt < before.debt) payDebt(mixer, now.debt === 0)
      if (now.chapter > before.chapter) chapterUp(mixer, now.chapter)
    }
    before = now
  }
  careerStore.subscribe(check)
  subscribe(check)
}
