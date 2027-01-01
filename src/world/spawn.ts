// Rải con vật: mỗi lượt lặn bốc chỗ mới từ danh sách chỗ trống đo sẵn (tools/creatures/cho-dat.cjs).
// Không import three.js để kiểm thử được bằng node.
import type { SpeciesId, ZoneId } from '../game/types.ts'
import type { Placement } from './creatures.ts'
import type { Rock } from './rocks.ts'
import spawnSpots from './spawnSpots.json' with { type: 'json' }

/** x, z, bán kính không có gì che, hướng quay lưng vào vật che gần nhất (OPEN là không có) */
export type Spot = number[]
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
}

/** Thuyền và chỗ xuống nước ở gần gốc toạ độ */
const ENTRY_CLEAR_M = 3
/** Chỗ thợ lặn lơ lửng lúc chộp: cao hơn đáy và lệch sang bên ngần này, cộng bề ngang thân */
const HOVER_M = 0.75
const BODY_M = 0.55
/** Nước đẩy người từ 5 m sát rìa (player.ts), cộng chỗ đứng chọc que cạnh con vật */
const EDGE_CLEAR_M = 6.5
/** Gần hơn mức này coi như vẫn chỗ của lượt trước, mét */
const STALE_M = 2
/** Gần hơn mức này là hai con chồng lên nhau, mét */
const TOUCH_M = 0.8
const away = ({ x, z }: { x: number; z: number }) => Math.hypot(x, z)
/** Người lặn đứng cách con vật chừng này lúc bắt. Nền ở đó cao hơn con vật quá mức thì bị nâng lên, tay không với tới, mét */
const REACH_RING_M = 0.8
const MAX_RISE_M = 0.25
const between = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

function toPlacement([x, z, clear, facing]: Spot, random: () => number): Placement {
  const sheltered = facing !== OPEN && clear < SHELTER_M
  return { x, z, yaw: sheltered ? facing + (random() - 0.5) : random() * Math.PI * 2, roomM: clear }
}

/** Chỗ rải của một vùng: đáy đang vẽ, vật cản, và những con đã có chỗ */
export interface SpawnGround {
  height: (x: number, z: number) => number
  rocks: Rock[]
  taken: Placement[]
  bounds: { halfWidth: number; length: number }
  /** Chỗ của lượt trước, chỉ dùng lại khi hết chỗ khác */
  before: Placement[]
}

const isInside = ({ halfWidth, length }: SpawnGround['bounds'], x: number, z: number) =>
  Math.abs(x) < halfWidth - EDGE_CLEAR_M && z < length - EDGE_CLEAR_M

export const isStale = (place: { x: number; z: number }, before: Placement[]) => before.some((old) => between(old, place) < STALE_M)

/** Xáo ngẫu nhiên, chỗ vừa dùng ở lượt trước xếp sau cùng */
export function shuffleFresh<T extends { x: number; z: number }>(places: T[], before: Placement[], random: () => number = Math.random): T[] {
  return places
    .map((place) => ({ place, order: random() + Number(isStale(place, before)) }))
    .sort((a, b) => a.order - b.order)
    .map(({ place }) => place)
}

/** Khối va chạm to hơn hình của đá, nên chỗ trông trống vẫn có thể bị đẩy ra */
const canHover = (rocks: Rock[], x: number, y: number, z: number) =>
  rocks.every(({ center, radius }) => Math.hypot(center.x - x, center.y - y, center.z - z) > radius + BODY_M)

/** Chỗ dốc quá thì đứng phía cao hơn không chộp được con vật */
function isLevel(height: SpawnGround['height'], x: number, z: number) {
  const limit = height(x, z) + MAX_RISE_M
  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
    if (height(x + Math.sin(angle) * REACH_RING_M, z + Math.cos(angle) * REACH_RING_M) > limit) return false
  }
  return true
}

/** Danh sách trả về chỉ gồm con mới */
export function scatterPlacements(
  spots: Spot[],
  rule: SpawnRule,
  { height, rocks, taken, bounds, before }: SpawnGround,
  random: () => number = Math.random,
): Placement[] {
  const [minDepth, maxDepth] = rule.depthM
  const usable = spots.filter(([x, z, clear]) => {
    const distance = Math.hypot(x, z)
    const floor = height(x, z)
    const isReachable = isInside(bounds, x, z) && distance > ENTRY_CLEAR_M && distance < rule.reachM && -floor >= minDepth && -floor <= maxDepth
    return clear >= rule.clearM && isReachable && canHover(rocks, x, floor + HOVER_M, z) && isLevel(height, x, z)
  })
  const pool = shuffleFresh(usable.map((spot) => toPlacement(spot, random)), before, random)
  const chosen: Placement[] = []
  const pick = (fits: (place: Placement) => boolean) => {
    const isApart = (place: Placement, gapM: number) => [...taken, ...chosen].every((other) => between(other, place) >= gapM)
    // hết chỗ thưa thì chịu đứng gần hơn, còn hơn thiếu con cho nhiệm vụ, nhưng không bao giờ chồng lên nhau
    for (const gapM of [rule.gapM, rule.gapM / 2, TOUCH_M]) {
      const place = pool.find((option) => fits(option) && isApart(option, gapM))
      if (place) return chosen.push(place)
    }
  }
  const nearCount = Math.min(rule.count, rule.near.count)
  for (let i = 0; i < nearCount; i++) pick((place) => away(place) < rule.near.withinM)
  for (let i = chosen.length; i < rule.count; i++) pick(() => true)
  return chosen
}

const RULES: Record<SpeciesId, Omit<SpawnRule, 'count'>> = {
  top_shell: { near: { count: 5, withinM: 10 }, reachM: 32, clearM: 0.4, gapM: 2.5, depthM: [1.5, 8] },
  blue_crab: { near: { count: 2, withinM: 11 }, reachM: 34, clearM: 0.6, gapM: 4, depthM: [2, 8] },
  green_lobster: { near: { count: 1, withinM: 14 }, reachM: 34, clearM: 0.5, gapM: 3, depthM: [2, 14] },
  // tôm bông bán giá cao nên vẫn chỉ ở dưới sâu
  ornate_lobster: { near: { count: 0, withinM: 0 }, reachM: 45, clearM: 0.6, gapM: 3, depthM: [16, 24] },
  // phải vòng ra sau lưng mới bắt được
  king_crab: { near: { count: 1, withinM: 18 }, reachM: 32, clearM: 1.2, gapM: 6, depthM: [10, 32] },
}

/** Chỗ ngẫu nhiên khắp vùng cho count con của một loài, tránh các con đã có chỗ */
export function scatterSpecies(zone: ZoneId, species: SpeciesId, count: number, ground: SpawnGround) {
  return scatterPlacements(spawnSpots[zone], { ...RULES[species], count }, ground)
}

/** Khe hẹp sát đá, không loài bắt được nào nằm ở đây */
export const tightSpots = (zone: ZoneId): Spot[] => {
  const tightest = Math.min(...Object.values(RULES).map(({ clearM }) => clearM))
  return spawnSpots[zone].filter(([, , clear]) => clear < tightest)
}
