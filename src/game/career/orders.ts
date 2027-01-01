// Đơn hàng trong ngày: luật chấm và thưởng. Việc sinh đơn nằm ở day.ts.
import dayData from '../data/day.json' with { type: 'json' }
import type { CareerCatch, CareerSpecies, CareerState, Order, OrderBonus, OrderResult } from './types.ts'

const { mainBrandAdd, bonusBrandAdd } = dayData.orders.reward
const { bonusKinds } = dayData.orders
const MAX_LEVEL = 4

interface Haul {
  bag: CareerCatch[]
  /** phần hơi còn lại lúc lên thuyền, từ 0 tới 1 */
  airLeft: number
}

const countOf = (bag: CareerCatch[], species: CareerSpecies) => bag.filter((item) => item.species === species).length

function isBonusDone(bonus: OrderBonus, { main }: Order, { bag, airLeft }: Haul) {
  if (bonus.kind === 'count') return countOf(bag, bonus.species) >= bonus.count
  if (bonus.kind === 'no_damage') return bag.every((item) => !item.damaged)
  if (bonus.kind === 'air_left') return airLeft >= bonusKinds.air_left.minAir
  return countOf(bag, main.species) >= main.count + bonusKinds.extra.add
}

/** Mục tiêu thêm chỉ tính khi đã xong mục tiêu chính. */
export function judgeOrder(order: Order, haul: Haul): OrderResult {
  const main = countOf(haul.bag, order.main.species) >= order.main.count
  return { main, bonus: main && !!order.bonus && isBonusDone(order.bonus, order, haul) }
}

export const nextOrderLevel = (level: number, isDone: boolean) => (isDone ? Math.min(MAX_LEVEL, level + 1) : Math.max(1, level - 1))

export function orderReward({ order, orderResult }: CareerState) {
  if (!order || !orderResult) return 0
  return (orderResult.main ? order.main.cash : 0) + (orderResult.bonus ? order.bonus!.cash : 0)
}

/** Cộng thẳng vào hệ số thương hiệu của ngày, sau khi đã tính khách ngán. */
export function orderBrandAdd({ orderResult }: CareerState) {
  return (orderResult?.main ? mainBrandAdd : 0) + (orderResult?.bonus ? bonusBrandAdd : 0)
}
