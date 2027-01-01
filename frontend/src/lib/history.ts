/** Undo and redo for one edited value. @author: Ngoc Luong <ngocluongg0101@gmail.com> */

export interface History<T> {
  past: T[]
  now: T
  future: T[]
  /** What the last change touched, and when: dragging one handle is one step, not a hundred. */
  key: string
  at: number
}

const LIMIT = 100
const SAME_STEP_MS = 800

export const startHistory = <T>(now: T): History<T> => ({ past: [], now, future: [], key: '', at: 0 })

export function change<T>(history: History<T>, next: T, key: string, at: number): History<T> {
  const joined = key !== '' && key === history.key && at - history.at < SAME_STEP_MS
  return { past: joined ? history.past : [...history.past, history.now].slice(-LIMIT), now: next, future: [], key, at }
}

export function undo<T>(history: History<T>): History<T> {
  if (!history.past.length) return history
  return { past: history.past.slice(0, -1), now: history.past[history.past.length - 1], future: [history.now, ...history.future], key: '', at: 0 }
}

export function redo<T>(history: History<T>): History<T> {
  if (!history.future.length) return history
  return { past: [...history.past, history.now], now: history.future[0], future: history.future.slice(1), key: '', at: 0 }
}
