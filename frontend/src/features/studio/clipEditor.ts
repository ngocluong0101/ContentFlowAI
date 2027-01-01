/** The clip being edited, shared by the clip panel, the timeline and the crop preview. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useState } from 'react'
import type { Part } from '@/features/studio/time'
import { formatClock, parseClock } from '@/lib/format'
import { change, redo, startHistory, undo, type History } from '@/lib/history'
import type { Clip, ClipDraft, Range, Recipe } from '@/types'

export interface ClipForm {
  name: string
  kind: string
  parts: Part[]
  recipe: Recipe
  brand_kit_id: number | null
  draft: ClipDraft
  product_ids: number[]
}

const toForm = (clip: Clip): ClipForm => ({
  name: clip.name,
  kind: clip.kind,
  parts: clip.ranges.map((r) => ({ start: formatClock(r.start), end: formatClock(r.end) })),
  recipe: clip.recipe,
  brand_kit_id: clip.brand_kit_id,
  draft: clip.draft,
  product_ids: clip.product_ids,
})

/** Null when a part cannot be read, is too short or runs past the video. */
export function toRanges(parts: Part[], duration: number): Range[] | null {
  const ranges = parts.map((p) => ({ start: parseClock(p.start), end: parseClock(p.end) }))
  const good = ranges.length > 0 && ranges.every((r) => r.start !== null && r.end !== null && r.end - r.start >= 0.2 && r.end <= duration + 0.05)
  return good ? (ranges as Range[]) : null
}

export const clipLength = (ranges: Range[], speed: number) => ranges.reduce((total, r) => total + r.end - r.start, 0) / speed

export function useClipEditor() {
  const [state, setState] = useState<{ clip: Clip; saved: string; history: History<ClipForm> } | null>(null)
  const form = state?.history.now ?? null
  return {
    clip: state?.clip ?? null,
    form,
    dirty: state !== null && JSON.stringify(form) !== state.saved,
    canUndo: Boolean(state?.history.past.length),
    canRedo: Boolean(state?.history.future.length),
    open: (clip: Clip) => {
      const first = toForm(clip)
      setState({ clip, saved: JSON.stringify(first), history: startHistory(first) })
    },
    /** The server took the form: keep the undo steps, forget that it was unsaved. */
    saved: (clip: Clip, sent: ClipForm) => setState((s) => s && s.clip.id === clip.id ? { ...s, clip, saved: JSON.stringify(sent) } : s),
    close: () => setState(null),
    /** Changes with the same key in quick succession are one undo step. */
    set: (next: Partial<ClipForm>, key = '') => setState((s) => s && { ...s, history: change(s.history, { ...s.history.now, ...next }, key, Date.now()) }),
    undo: () => setState((s) => s && { ...s, history: undo(s.history) }),
    redo: () => setState((s) => s && { ...s, history: redo(s.history) }),
  }
}
export type ClipEditor = ReturnType<typeof useClipEditor>
