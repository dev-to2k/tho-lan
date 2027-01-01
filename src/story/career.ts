// Nối bản đầy đủ vào cốt truyện: chặng, hợp đồng, mua đồ, chợ. Chỉ đọc, không đổi gì của career.
import type { CareerState } from '../game/career/types.ts'
import type { CatchItem, GameState } from '../game/types.ts'
import { getCareer } from '../game/career/career.ts'
import { CHAPTERS, openContract } from '../game/career/rules.ts'
import economy from '../game/data/economy.json' with { type: 'json' }
import { careerStore, isCareer } from '../game/save.ts'
import { getState, subscribe } from '../game/store.ts'
import { enterChapter, sayBark, signal } from './director.ts'
import { isAshorePhase } from './place.ts'
import { getProgress } from './progress.ts'
import { sceneFor } from './script.ts'

/** Ngưỡng ở meta.situationRules của dialogue.json */
const GOOD_DIVE = 0.8
const BAD_DIVE = 0.3
const GOOD_PRICE = 1.1
const LOW_PRICE = 0.9
const SAME_ZONE_DIVES = 3

let lastGame: GameState = getState()
let lastCareer: CareerState = getCareer()
/** số lượt liền nhau ở cùng một vùng */
let streak = { zone: '', dives: 0 }

const hasSeen = (trigger: string, target: string) => sceneFor(trigger, target, getProgress().seen) === null
const hasBusiness = ({ biz }: CareerState) => Object.values(biz).some((level) => level > 0)
const chapterRank = (id: string) => CHAPTERS.findIndex((chapter) => chapter.id === id)

// --- Chặng và hợp đồng ---

/** Giàu nhanh có thể nhảy nhiều chặng một lúc, chặng nào cũng có cảnh. */
function announceChapters(before: CareerState, now: CareerState) {
  const passed = CHAPTERS.slice(chapterRank(before.chapter) + 1, chapterRank(now.chapter) + 1)
  passed.forEach(({ id }) => signal('chapter_enter', id))
}

function announceContracts(before: CareerState, now: CareerState) {
  const done = now.contractsDone.filter((id) => !before.contractsDone.includes(id))
  done.forEach((id) => signal('contract_done', id))
}

/** Lời mời hợp đồng và cảnh kết chờ cảnh vào chặng phát xong. */
function announceNext(career: CareerState) {
  if (!hasSeen('chapter_enter', career.chapter)) return
  const contract = openContract(career)
  if (contract && !hasSeen('contract_start', contract.chapter)) signal('contract_start', contract.chapter)
  if (career.chapter === 'ch7' && sceneFor('ending', null, getProgress().seen)) signal('ending', null)
}

// --- Mua ---

function buy(id: string) {
  if (hasSeen('first_buy', id)) sayBark('buy_generic')
  else signal('first_buy', id)
}

function announcePurchases(before: CareerState, now: CareerState) {
  now.gear.filter((id) => !before.gear.includes(id)).forEach(buy)
  const grown = Object.entries(now.biz).filter(([id, level]) => level > before.biz[id as keyof CareerState['biz']])
  grown.forEach(([id]) => buy(id))
}

// --- Bán hàng ---

function saleSituation(bag: CatchItem[]) {
  const { market, soldToday } = getCareer()
  const mean = bag.reduce((sum, { species }) => sum + (market[species] ?? 1), 0) / bag.length
  if (bag.some((item) => item.damaged)) return 'sell_damaged'
  if (bag.some(({ species }) => (soldToday[species] ?? 0) > economy.market.bulkFreeCount)) return 'sell_bulk_drop'
  if (mean >= GOOD_PRICE) return 'sell_high_price'
  return mean <= LOW_PRICE ? 'sell_low_price' : null
}

function followSale(before: GameState, now: GameState) {
  if (before.bag.length === 0 || now.bag.length > 0) return
  const situation = saleSituation(before.bag)
  if (situation) sayBark(situation)
}

// --- Về bờ, ra khơi ---

function missedContract(bag: CatchItem[]) {
  const contract = openContract(getCareer())
  if (!contract || contract.zone !== getCareer().diveZone) return false
  return hasSeen('contract_start', contract.chapter) && bag.some((item) => item.species === contract.species)
}

function comeAshore() {
  const career = getCareer()
  const isSameZone = streak.zone === career.diveZone
  streak = { zone: career.diveZone, dives: isSameZone ? streak.dives + 1 : 1 }
  // game xét hợp đồng ngay sau khi đổi sang màn bờ, chờ xét xong
  queueMicrotask(() => {
    if (missedContract(getState().bag)) return sayBark('contract_fail')
    if (streak.dives >= SAME_ZONE_DIVES && hasBusiness(career)) sayBark('zone_repeat')
  })
}

/** Điểm chuyến hôm qua, suy lại từ hệ số thương hiệu đã trả. */
function talkAboutYesterday(zone: CareerState['diveZone']) {
  const { lastPayout } = getCareer()
  if (!lastPayout || lastPayout.amount <= 0) return
  const { min, maxByZone } = economy.brand
  const score = (lastPayout.brand - min) / (maxByZone[zone] - min)
  if (score >= GOOD_DIVE) sayBark('brand_high')
  if (score <= BAD_DIVE) sayBark('brand_low')
}

// --- Theo dõi ---

function followCareer() {
  const before = lastCareer
  const now = getCareer()
  lastCareer = now
  // ở màn chính là đang nạp ván, không phải người chơi vừa làm được
  const { phase } = getState()
  if (!isCareer() || phase === 'title' || phase === 'loading') return
  // tiền làm ăn cộng lúc ra khơi cũng có thể đủ lên chặng, cảnh chờ lần về bờ sau
  announceContracts(before, now)
  announceChapters(before, now)
  // kệ nhỏ trên bến mở lúc game tạm dừng
  if (!isAshorePhase(phase) && phase !== 'paused') return
  announcePurchases(before, now)
  announceNext(now)
  if (now.diveZone !== before.diveZone) signal('zone_first_enter', now.diveZone)
}

const AT_SEA: string[] = ['surface', 'diving', 'voyage', 'blackout']
let zoneYesterday: CareerState['diveZone'] = 'zone_reef'

function followGame() {
  const before = lastGame
  const now = getState()
  lastGame = now
  if (!isCareer() || now.phase === 'title' || now.phase === 'loading') return
  if (before.phase === 'title') return enterChapter(getCareer().chapter)
  // bảng cân ở bến mở lúc game tạm dừng
  if (now.phase === before.phase) followSale(before, now)
  if (AT_SEA.includes(before.phase) && isAshorePhase(now.phase)) {
    zoneYesterday = getCareer().diveZone
    return comeAshore()
  }
  if (isAshorePhase(before.phase) && now.day > before.day) talkAboutYesterday(zoneYesterday)
}

/** Gọi sau khi cốt truyện đã theo dõi store, để câu ở đây nói sau câu chung. */
export function startCareerStory() {
  lastGame = getState()
  lastCareer = getCareer()
  subscribe(followGame)
  careerStore.subscribe(followCareer)
}
