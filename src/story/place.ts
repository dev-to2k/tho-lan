import { getState } from '../game/store.ts'

/** 'market' là màn cân và bán, 'shore' là bến đi lại được */
const ASHORE: string[] = ['market', 'shore']

export const isAshorePhase = (phase: string) => ASHORE.includes(phase)
export const isAshore = () => isAshorePhase(getState().phase)
