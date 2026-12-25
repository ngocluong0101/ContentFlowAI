/** Ruler, film strip, kept parts and subtitles on one time axis. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { FRAMES, useFilmstrip, useVideoTime, type Part } from '@/features/studio/time'
import { formatClock, formatDuration, parseClock } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Segment } from '@/types'

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600]

export function Timeline(props: {
  src: string
  duration: number
  player: RefObject<HTMLVideoElement>
  parts: Part[]
  onParts: (parts: Part[]) => void
  segments: Segment[]
  onSegment: () => void
}) {
  const { duration, player, parts, segments } = props
  const track = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLDivElement>(null)
  const frames = useFilmstrip(props.src, duration)
  const step = STEPS.find((s) => duration / s <= 9) ?? Math.ceil(duration / 9)
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step).filter((t) => t < duration * 0.97)
  const left = (time: number) => `${(Math.min(time, duration) / duration) * 100}%`
  const timeAt = (clientX: number) => {
    const box = track.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * duration
  }
  const seek = (time: number) => {
    if (player.current) player.current.currentTime = Math.max(0, Math.min(duration - 0.01, time))
  }
  const drag = (event: PointerEvent<HTMLElement>, move: (time: number) => void) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    target.focus()
    const on = (e: globalThis.PointerEvent) => move(timeAt(e.clientX))
    target.addEventListener('pointermove', on)
    target.addEventListener('lostpointercapture', () => target.removeEventListener('pointermove', on), { once: true })
    move(timeAt(event.clientX))
  }
  const keys = (event: KeyboardEvent) => {
    const now = player.current?.currentTime ?? 0
    const next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: duration }[event.key]
    if (next === undefined) return
    event.preventDefault()
    seek(next)
  }
  const kept = parts.map((p) => ({ start: parseClock(p.start), end: parseClock(p.end) }))
  const setEdge = (index: number, edge: 'start' | 'end') => (time: number) => {
    const other = kept[index][edge === 'start' ? 'end' : 'start'] ?? 0
    const value = edge === 'start' ? Math.min(time, other - 0.2) : Math.max(time, other + 0.2)
    const text = formatClock(Math.max(0, Math.min(duration, value)))
    props.onParts(parts.map((p, i) => (i === index ? { ...p, [edge]: text } : p)))
    seek(value)
  }

  return (
    <div className="shrink-0 select-none border-t bg-panel px-4 pb-3 pt-2">
      <div className="relative h-4" aria-hidden>
        {ticks.map((t) => (
          <span key={t} className="absolute top-0 border-l border-line-strong pl-1 text-micro tabular-nums text-muted" style={{ left: left(t) }}>{formatDuration(t)}</span>
        ))}
      </div>
      <div ref={track} className="relative mt-1">
        <div
          ref={slider}
          role="slider"
          tabIndex={0}
          aria-label="Vị trí phát"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          // Playhead keeps this current without re-rendering the whole timeline.
          aria-valuenow={0}
          onPointerDown={(event) => drag(event, seek)}
          onKeyDown={keys}
          className="relative flex h-12 cursor-pointer touch-none overflow-hidden rounded-lg bg-raised"
        >
          {frames.map((src, i) => <img key={i} src={src} alt="" draggable={false} style={{ width: `${100 / FRAMES}%` }} className="h-full shrink-0 animate-fade-in object-cover" />)}
          {/* What will be cut away is dimmed. */}
          {kept.length > 0 && kept.every((p) => p.start !== null && p.end !== null) && <Dimmed kept={kept as { start: number; end: number }[]} duration={duration} />}
        </div>
        {kept.map((part, index) =>
          part.start === null || part.end === null || part.end <= part.start ? null : (
            <div key={index} className="pointer-events-none absolute top-0 h-12 rounded-lg border-2 border-accent" style={{ left: left(part.start), width: `calc(${left(part.end)} - ${left(part.start)})` }}>
              {(['start', 'end'] as const).map((edge) => (
                <button
                  key={edge}
                  type="button"
                  aria-label={`${edge === 'start' ? 'Đầu' : 'Cuối'} đoạn ${index + 1}, kéo để đổi`}
                  onPointerDown={(event) => drag(event, setEdge(index, edge))}
                  onKeyDown={(event) => {
                    const by = { ArrowLeft: -0.1, ArrowRight: 0.1 }[event.key]
                    if (!by) return
                    event.preventDefault()
                    setEdge(index, edge)((part[edge] ?? 0) + by)
                  }}
                  className={cn('pointer-events-auto absolute inset-y-0 flex w-3 cursor-ew-resize touch-none items-center justify-center bg-accent', edge === 'start' ? '-left-0.5 rounded-l-md' : '-right-0.5 rounded-r-md')}
                >
                  <span className="h-4 w-0.5 rounded-full bg-accent-ink/70" />
                </button>
              ))}
            </div>
          ),
        )}
        {segments.length > 0 && (
          <div className="relative mt-1.5 h-6">
            {segments.map((s, i) => (
              <button
                key={i}
                type="button"
                title={s.text}
                aria-label={`Phụ đề ${formatClock(s.start)}: ${s.text}`}
                onClick={() => (seek(s.start + 0.01), props.onSegment())}
                className="absolute inset-y-0 min-w-1 truncate rounded border border-info/40 bg-info/15 px-1.5 text-left text-micro leading-[1.375rem] text-ink hover:bg-info/25"
                style={{ left: left(s.start), width: `calc(${left(Math.max(s.end, s.start))} - ${left(s.start)} - 1px)` }}
              >
                {s.text}
              </button>
            ))}
          </div>
        )}
        <Playhead player={player} duration={duration} slider={slider} />
      </div>
    </div>
  )
}

function Dimmed({ kept, duration }: { kept: { start: number; end: number }[]; duration: number }) {
  const sorted = [...kept].sort((a, b) => a.start - b.start)
  const gaps: [number, number][] = []
  let at = 0
  for (const { start, end } of sorted) {
    if (start > at) gaps.push([at, start])
    at = Math.max(at, end)
  }
  if (at < duration) gaps.push([at, duration])
  return gaps.map(([a, b]) => <span key={a} className="absolute inset-y-0 bg-canvas/80" style={{ left: `${(a / duration) * 100}%`, width: `${((b - a) / duration) * 100}%` }} />)
}

function Playhead({ player, duration, slider }: { player: RefObject<HTMLVideoElement>; duration: number; slider: RefObject<HTMLDivElement> }) {
  const time = useVideoTime(player)
  const second = Math.round(time)
  useEffect(() => {
    slider.current?.setAttribute('aria-valuenow', String(second))
    slider.current?.setAttribute('aria-valuetext', `${formatDuration(second)} trên ${formatDuration(duration)}`)
  }, [slider, second, duration])
  return (
    <span aria-hidden className="pointer-events-none absolute -bottom-1 -top-1.5 w-0.5 -translate-x-1/2 rounded-full bg-ink shadow-[0_0_0_1px_rgb(0_0_0/0.45)]" style={{ left: `${(Math.min(time, duration) / duration) * 100}%` }}>
      <span className="absolute -left-[4px] -top-0.5 h-2.5 w-2.5 rounded-full bg-ink ring-1 ring-black/40" />
    </span>
  )
}
