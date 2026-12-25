/** Drag handle between two panels; arrow keys work too. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import type { KeyboardEvent, PointerEvent } from 'react'

/** `side` is the side of the handle on which the resized panel sits. */
export function Resizer(props: { label: string; value: number; min: number; max: number; side: 'left' | 'right'; onChange: (width: number) => void }) {
  const clamp = (width: number) => Math.round(Math.max(props.min, Math.min(props.max, width)))
  const sign = props.side === 'left' ? 1 : -1
  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    const from = event.clientX
    handle.setPointerCapture(event.pointerId)
    const move = (e: globalThis.PointerEvent) => props.onChange(clamp(props.value + (e.clientX - from) * sign))
    handle.addEventListener('pointermove', move)
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true })
  }
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key]
    if (!step) return
    event.preventDefault()
    props.onChange(clamp(props.value + step * sign))
  }
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={props.label}
      aria-valuenow={props.value}
      aria-valuemin={props.min}
      aria-valuemax={props.max}
      tabIndex={0}
      onPointerDown={down}
      onKeyDown={keys}
      className="group hidden w-3 shrink-0 cursor-col-resize touch-none items-center justify-center rounded xl:flex"
    >
      <span className="h-10 w-1 rounded-full bg-line-strong opacity-50 transition-[height,background-color,opacity] group-hover:h-16 group-hover:bg-accent group-hover:opacity-100 group-focus-visible:bg-accent" />
    </div>
  )
}
