import { useSyncExternalStore } from 'react'
import type { GameEvent, GameState } from './types.ts'
import { initialState } from './balance.ts'

/** Store tối giản, dùng cho game và cho vài trạng thái riêng của UI. */
export function createStore<T extends object>(initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  const getState = () => state
  const setState = (partial: Partial<T>) => {
    const keys = Object.keys(partial) as (keyof T)[]
    if (keys.every((key) => Object.is(state[key], partial[key]))) return
    state = { ...state, ...partial }
    listeners.forEach((fn) => fn())
  }
  const subscribe = (fn: () => void) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }
  /** Selector phải trả về giá trị nguyên thủy hoặc tham chiếu ổn định. */
  const useStore = <S,>(selector: (state: T) => S) =>
    useSyncExternalStore(subscribe, () => selector(state))
  return { getState, setState, subscribe, useStore }
}

const game = createStore<GameState>(initialState())

export const getState = game.getState
export const setState = game.setState
export const subscribe = game.subscribe
export const useGame = game.useStore

const eventListeners = new Set<(event: GameEvent) => void>()

export function emit(event: GameEvent) {
  eventListeners.forEach((fn) => fn(event))
}

export function onEvent(fn: (event: GameEvent) => void) {
  eventListeners.add(fn)
  return () => {
    eventListeners.delete(fn)
  }
}
