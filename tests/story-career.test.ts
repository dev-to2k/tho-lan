import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import type { CatchItem } from '../src/game/types.ts'
import type { Contract } from '../src/game/career/types.ts'
import { addCatch, backToTitle, continueGame, finishDive, newGame, sellAll, startDive } from '../src/game/actions.ts'
import { buyBiz, buyGear, getCareer, PLAYABLE_ZONES, sail, setCareer } from '../src/game/career/career.ts'
import { initialCareer, openContract } from '../src/game/career/rules.ts'
import { setState } from '../src/game/store.ts'
import data from '../src/story/data/dialogue.json' with { type: 'json' }
import tutorial from '../src/story/data/tutorial.json' with { type: 'json' }
import { skipScene, startStory } from '../src/story/director.ts'
import { getProgress, setProgress } from '../src/story/progress.ts'
import type { StoryGame } from '../src/story/types.ts'
import { getView, setView } from '../src/story/view.ts'

const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) },
})

startStory({
  player: { position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, speed: 0, atSurface: true },
  world: { creatures: [] },
} as unknown as StoryGame)

const settle = () => new Promise((resolve) => setImmediate(resolve))
const barkTexts = (situation: string) => data.barks.filter((bark) => bark.situation === situation).flatMap((bark) => bark.lines)
const says = (situation: string) => getView().subtitles.some((line) => barkTexts(situation).includes(line.text))

async function skipAll() {
  const ids: string[] = []
  await settle()
  while (getView().scene) {
    ids.push(getView().scene!.id)
    skipScene()
    await settle()
  }
  return ids
}

/** Lặn một lượt rồi lên bờ, trả về các cảnh vừa phát. */
async function dive(...bag: [species: CatchItem['species'], kg: number, damaged?: boolean][]) {
  startDive()
  bag.forEach((item) => addCatch(...item))
  finishDive()
  return skipAll()
}

/** Góp đủ ba lần cho chiếc thuyền của cha, mua luôn mọi món phải có trước */
function repairBoat() {
  setState({ money: 25_000_000 })
  const ids = ['mask_old', 'bag_net', 'tank_small', 'boat_basket', 'boat_fix_1', 'boat_fix_2', 'boat_wood'] as const
  ids.forEach((id) => buyGear(id))
  assert.ok(getCareer().gear.includes('boat_wood'))
}

async function nextDay() {
  setView({ subtitles: [] })
  assert.ok(sail('zone_reef'))
  return skipAll()
}

beforeEach(async () => {
  await settle()
  backToTitle()
  memory.clear()
  setCareer({ ...initialCareer(), active: true })
  newGame()
  await skipAll()
  setProgress({ tutorialDone: tutorial.steps.map((step) => step.id) })
})

test('hết phần khởi đầu thì sang ch1', async () => {
  await dive(['top_shell', 0.3])
  repairBoat()
  assert.ok((await skipAll()).includes('ch1_enter'), 'phát ngay dù lượt này đã đủ hai cảnh')
  assert.equal(getProgress().chapter, 'ch1')
})

test('mua lần đầu có cảnh riêng, món không có cảnh thì nói một câu', async () => {
  await dive()
  setState({ money: 900_000_000 })
  assert.ok(buyGear('fins_basic'))
  assert.ok(says('buy_generic'))
  assert.ok(buyGear('tank_small'))
  assert.deepEqual(await skipAll(), ['buy_tank_small'])
})

test('bán hàng: gãy râu, giá cao, giá thấp mỗi lúc một lời', async () => {
  await dive(['green_lobster', 0.5, true])
  sellAll()
  assert.ok(says('sell_damaged'))
  const cases = [[1.2, 'sell_high_price'], [0.8, 'sell_low_price']] as const
  for (const [mult, situation] of cases) {
    await nextDay()
    setCareer({ market: { green_lobster: mult } })
    await dive(['green_lobster', 0.5])
    sellAll()
    assert.ok(says(situation), situation)
  }
})

test('ra khơi thì câu ở bờ tắt, không theo xuống nước', async () => {
  await dive(['green_lobster', 0.5, true])
  setProgress({ seen: data.scenes.map((scene) => scene.id) })
  sellAll()
  assert.ok(sail('zone_reef'))
  assert.ok(!says('sell_damaged'))
})

test('nạp ván cũ không báo lại đồ đã mua', async () => {
  await dive()
  setState({ money: 900_000_000 })
  buyGear('tank_small')
  await skipAll()
  backToTitle()
  continueGame()
  assert.deepEqual(await skipAll(), [])
  assert.ok(!says('buy_generic'))
})

test('hợp đồng: trượt thì có lời, chỉ sau khi đã nghe lời mời', async () => {
  setState({ debt: 0 })
  setCareer({ chapter: 'ch4' })
  setProgress({ chapter: 'ch4', seen: data.scenes.filter((scene) => scene.trigger !== 'contract_start').map((scene) => scene.id) })
  await dive()
  assert.deepEqual(await nextDay(), ['contract5_start'])
  const { species, zone } = openContract(getCareer())!
  setCareer({ diveZone: zone })
  startDive()
  setState({ bag: [{ id: 1, species, weightKg: 0.1, damaged: true }] as CatchItem[] })
  finishDive()
  await skipAll()
  assert.ok(says('contract_fail'))
})

/** Đủ hàng cho hợp đồng, đặt thẳng vào túi vì vùng xa chưa mở. */
function contractBag({ species, minKg, count }: Contract) {
  return Array.from({ length: count }, (_, id) => ({ id, species, weightKg: minKg, damaged: false })) as CatchItem[]
}

test('chơi từ số 0 tới 1 tỷ USD: đủ tám chặng, mọi cảnh mạch chính, rồi cảnh kết', async () => {
  PLAYABLE_ZONES.push('zone_wall', 'zone_fjord')
  const played: string[] = []
  const WORTH = { ch1: 60e6, ch2: 250e6, ch3: 1e9, ch4: 50e9, ch5: 1e12, ch6: 25e12, ch7: 25e12 }
  for (let day = 0; day < 90 && !played.includes('ending'); day++) {
    startDive()
    const contract = openContract(getCareer())
    if (contract && getProgress().seen.includes(`contract${contract.chapter.slice(2)}_start`)) {
      setCareer({ diveZone: contract.zone })
      setState({ bag: contractBag(contract) })
    } else addCatch('green_lobster', 0.6)
    finishDive()
    played.push(...(await skipAll()))
    sellAll()
    if (day === 5) {
      repairBoat()
    }
    if (day > 8 && day % 5 === 0) {
      setState({ money: WORTH[getCareer().chapter as keyof typeof WORTH] })
      buyBiz('biz_diver')
    }
    played.push(...(await skipAll()))
    assert.ok(sail('zone_reef'))
    const morning = await skipAll()
    assert.ok(morning.length <= 1, morning.join())
    played.push(...morning)
  }
  const index = (id: string) => played.indexOf(id)
  assert.equal(played.at(-1), 'ending')
  assert.equal(new Set(played).size, played.length, 'không cảnh nào phát hai lần')
  for (const n of [1, 2, 3, 4, 5, 6, 7]) assert.ok(index(`ch${n}_enter`) > index(`ch${n - 1}_enter`), `ch${n}`)
  for (const n of [5, 6, 7]) {
    assert.ok(index(`contract${n}_start`) > index(`ch${n - 1}_enter`), `mời ${n}`)
    assert.ok(index(`contract${n}_done`) > index(`contract${n}_start`), `xong ${n}`)
    assert.ok(index(`ch${n}_enter`) > index(`contract${n}_done`), `vào ${n}`)
  }
  const off = [...data.meta.featureScenes.egg, ...data.meta.featureScenes.blue_crab]
  const main = data.scenes.filter((s) => s.trigger === 'day_start' && s.priority >= 80 && s.target !== 'ch7' && !off.includes(s.id))
  assert.deepEqual(main.filter((scene) => index(scene.id) < 0).map((scene) => scene.id), [])
})
