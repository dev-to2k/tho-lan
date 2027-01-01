import type { BizId, CareerState, Gear } from '../game/career/types.ts'
import { GEAR } from '../game/career/rules.ts'
import { careerStore, isCareer } from '../game/save.ts'
import { getState, subscribe } from '../game/store.ts'
import type { Mixer } from './mixer.ts'
import { boatRepaired } from './day.ts'
import { buyGear, chapterUp, openBusiness } from './shore.ts'

const snapshot = () => {
  const { gear, biz, chapter } = careerStore.getState()
  return { gear, biz, chapter, phase: getState().phase }
}

/** Giây chờ trước kèn mừng lên chặng, khi thuyền của cha vừa hạ thủy */
const LAUNCH_SECONDS = 3.2

/** Mua sắm, làm ăn và lên chặng không có sự kiện riêng, nên so trạng thái trước và sau. */
export function followCareer(mixer: Mixer) {
  let before = snapshot()

  const playBiz = (biz: CareerState['biz']) => {
    const bought = (Object.keys(biz) as BizId[]).find((id) => biz[id] > before.biz[id])
    if (bought) openBusiness(mixer, bought, biz[bought])
  }

  const playGear = ({ group, tier }: Gear) => {
    if (group === 'boat_repair') boatRepaired(mixer, tier as 1 | 2 | 3)
    else buyGear(mixer, group)
  }

  const check = () => {
    const now = snapshot()
    // Nạp save hay vào ván mới đều diễn ra ở màn hình chính, lúc đó không phải là mua.
    const isPlaying = isCareer() && before.phase !== 'title' && now.phase !== 'title' && now.phase !== 'loading'
    if (isPlaying) {
      const gear = GEAR.find(({ id }) => now.gear.includes(id) && !before.gear.includes(id))
      if (gear) playGear(gear)
      playBiz(now.biz)
      if (now.chapter > before.chapter) chapterUp(mixer, now.chapter, gear?.group === 'boat_repair' ? LAUNCH_SECONDS : undefined)
    }
    before = now
  }
  careerStore.subscribe(check)
  subscribe(check)
}
