import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backToTitle, newGame, startBay } from '../src/game/actions.ts'
import { getState, setState } from '../src/game/store.ts'

test('đổi ván, sang Vịnh Sương hay về menu vẫn giữ góc nhìn đã chọn', () => {
  for (const change of [newGame, startBay, backToTitle]) {
    setState({ view: 'third', autoView: false })
    change()
    assert.equal(getState().view, 'third', change.name)
    assert.equal(getState().autoView, false, change.name)
  }
})
