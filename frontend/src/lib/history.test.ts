/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { change, redo, startHistory, undo } from './history'

test('a drag is one step, other changes are their own', () => {
  let h = startHistory(0)
  h = change(h, 1, 'start', 1000)
  h = change(h, 2, 'start', 1300)
  h = change(h, 3, 'end', 1400)
  h = change(h, 4, 'end', 9000)
  assert.deepEqual(h.past, [0, 2, 3])
  h = undo(undo(h))
  assert.deepEqual(h.now, 2)
  assert.deepEqual(redo(h).now, 3)
  // A new change after undo is never merged into the step before it, and drops what was undone.
  h = change(h, 7, 'start', 1500)
  assert.deepEqual([h.past, h.now, h.future], [[0, 2], 7, []])
})

test('nothing to undo or redo', () => {
  const h = startHistory('a')
  assert.deepEqual(undo(h), h)
  assert.deepEqual(redo(h), h)
})
