// Rải con vật: mỗi lượt lặn bốc chỗ mới từ danh sách chỗ trống đo sẵn (tools/creatures/cho-dat.cjs).
// Không import three.js để kiểm thử được bằng node.
import type { SpeciesId, ZoneId } from '../game/types.ts'
import type { Placement } from './creatures.ts'
import type { Rock } from './rocks.ts'
import spawnSpots from './spawnSpots.json' with { type: 'json' }

/** x, z, bán kính không có gì che, hướng quay lưng vào vật che gần nhất (OPEN là không có) */
type Spot = number[]
const OPEN = 9
/** Sát vật che hơn mức này thì con vật quay lưng vào đó, như nấp dưới gầm */
const SHELTER_M = 1.2

export interface SpawnRule {
  count: number
  /** Ngần này con đầu tiên phải nằm gần chỗ xuống nước, để lượt nào cũng có con bắt được sớm */
  near: { count: number; withinM: number }
  /** Xa nhất tính từ chỗ xuống nước, mét */
  reachM: number
  /** Khoảng trống tối thiểu quanh con vật, mét */
  clearM: number
  /** Cách mọi con khác ít nhất, mét */
  gapM: number
  /** Độ sâu đáy, mét */
  depthM: [min: number, max: number]
  /** Con dụ được bò ra trước mặt ngần này mét, nên phải quay mặt ra chỗ thoáng */
  crawlM?: number
}

/** Thuyền và chỗ xuống nước ở gần gốc toạ độ */
const ENTRY_CLEAR_M = 3
/** Chỗ thợ lặn lơ lửng lúc chộp: cao hơn đáy và lệch sang bên ngần này, cộng bề ngang thân */
const HOVER_M = 0.75
const BODY_M = 0.55
const away = ({ x, z }: { x: number; z: number }) => Math.hypot(x, z)
const between = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

function toPlacement([x, z, clear, facing]: Spot, random: () => number): Placement {
  const sheltered = facing !== OPEN && clear < SHELTER_M
  return { x, z, yaw: sheltered ? facing + (random() - 0.5) : random() * Math.PI * 2, roomM: clear }
}

/** Nền trước mặt cao hơn chỗ nằm ngần này thì con vật bò ra là chui vào dốc */
const FRONT_RISE_M = 0.3
const TURNS = 12

/** Giữ hướng đã bốc; hướng đó úp mặt vào dốc thì xoay ít nhất có thể cho trước mặt thoáng */
function faceOpen(place: Placement, crawlM: number, height: SpawnGround['height']): Placement {
  const { x, z } = place
  const rise = (yaw: number) => height(x + Math.sin(yaw) * crawlM, z + Math.cos(yaw) * crawlM) - height(x, z)
  const turns = Array.from({ length: TURNS + 1 }, (_, i) => (i / TURNS) * Math.PI)
  const yaws = turns.flatMap((turn) => [place.yaw + turn, place.yaw - turn])
  const open = yaws.find((yaw) => rise(yaw) < FRONT_RISE_M)
  return { ...place, yaw: open ?? yaws.reduce((best, yaw) => (rise(yaw) < rise(best) ? yaw : best)) }
}

/** Chỗ rải của một vùng: đáy đang vẽ, vật cản, và những con đã có chỗ */
export interface SpawnGround {
  height: (x: number, z: number) => number
  rocks: Rock[]
  taken: Placement[]
}

/** Khối va chạm to hơn hình của đá, nên chỗ trông trống vẫn có thể bị đẩy ra */
const canHover = (rocks: Rock[], x: number, y: number, z: number) =>
  rocks.every(({ center, radius }) => Math.hypot(center.x - x, center.y - y, center.z - z) > radius + BODY_M)

/** Danh sách trả về chỉ gồm con mới */
export function scatterPlacements(
  spots: Spot[],
  rule: SpawnRule,
  { height, rocks, taken }: SpawnGround,
  random: () => number = Math.random,
): Placement[] {
  const [minDepth, maxDepth] = rule.depthM
  const pool = spots
    .filter(([x, z, clear]) => {
      const distance = Math.hypot(x, z)
      const floor = height(x, z)
      const isReachable = distance > ENTRY_CLEAR_M && distance < rule.reachM && -floor >= minDepth && -floor <= maxDepth
      return clear >= rule.clearM && isReachable && canHover(rocks, x, floor + HOVER_M, z)
    })
    .map((spot) => ({ order: random(), place: toPlacement(spot, random) }))
    .sort((a, b) => a.order - b.order)
    .map(({ place }) => place)
  const chosen: Placement[] = []
  const pick = (fits: (place: Placement) => boolean) => {
    const isFree = (place: Placement) => !chosen.includes(place) && fits(place)
    const isApart = (place: Placement) => [...taken, ...chosen].every((other) => between(other, place) >= rule.gapM)
    // hết chỗ thưa thì chịu đứng gần nhau, còn hơn thiếu con cho nhiệm vụ
    const place = pool.find((option) => isFree(option) && isApart(option)) ?? pool.find(isFree)
    if (place) chosen.push(place)
  }
  for (let i = 0; i < Math.min(rule.count, rule.near.count); i++) pick((place) => away(place) < rule.near.withinM)
  while (chosen.length < rule.count && chosen.length < pool.length) pick(() => true)
  const { crawlM } = rule
  return crawlM ? chosen.map((place) => faceOpen(place, crawlM, height)) : chosen
}

const RULES: Record<SpeciesId, Omit<SpawnRule, 'count'>> = {
  top_shell: { near: { count: 5, withinM: 10 }, reachM: 32, clearM: 0.4, gapM: 2.5, depthM: [1.5, 8] },
  blue_crab: { near: { count: 2, withinM: 11 }, reachM: 34, clearM: 0.6, gapM: 4, depthM: [2, 8] },
  green_lobster: { near: { count: 1, withinM: 14 }, reachM: 34, clearM: 0.5, gapM: 3, depthM: [2, 14], crawlM: 0.8 },
  // tôm bông bán giá cao nên vẫn chỉ ở dưới sâu
  ornate_lobster: { near: { count: 0, withinM: 0 }, reachM: 45, clearM: 0.6, gapM: 3, depthM: [16, 24], crawlM: 0.8 },
  // phải vòng ra sau lưng mới bắt được
  king_crab: { near: { count: 1, withinM: 18 }, reachM: 32, clearM: 1.2, gapM: 6, depthM: [10, 32] },
}

/** Chỗ ngẫu nhiên khắp vùng cho count con của một loài, tránh các con đã có chỗ */
export function scatterSpecies(zone: ZoneId, species: SpeciesId, count: number, ground: SpawnGround) {
  return scatterPlacements(spawnSpots[zone], { ...RULES[species], count }, ground)
}
