/** One video in the grid. Only the hovered card plays, silently, so the page never runs several videos. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Eye } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { VideoThumb } from '@/components/VideoThumb'
import { IconButton } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/display'
import { Checkbox } from '@/components/ui/form'
import { formatDuration } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Video } from '@/types'

const PLAYABLE = /mp4|mov|webm|m4v/i

export function VideoCard(props: { video: Video; date: string; selected: boolean; selecting: boolean; onSelect: () => void; onPreview: () => void; menu: ReactNode }) {
  const { video, selected } = props
  const [playing, setPlaying] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const enter = () => {
    if (!PLAYABLE.test(video.container) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    timer.current = setTimeout(() => setPlaying(true), 450)
  }
  const leave = () => {
    clearTimeout(timer.current)
    setPlaying(false)
  }
  const fit = video.height >= video.width ? 'cover' : 'contain'
  const reveal = 'transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100'
  return (
    <li className={cn('group relative flex flex-col overflow-hidden rounded-xl border bg-panel shadow-card transition-colors hover:border-accent-soft/60', selected && 'border-accent ring-1 ring-accent hover:border-accent')}>
      <div className="relative" onMouseEnter={enter} onMouseLeave={leave}>
        <Link to={`/studio/${video.id}`} className="block" aria-label={`Mở ${video.name} trong Studio`}>
          <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} fit={fit} className="aspect-[4/5] w-full rounded-none" />
          {playing && <video src={`/api/videos/${video.id}/file`} muted autoPlay loop playsInline className={cn('absolute inset-0 h-full w-full animate-fade-in bg-raised', fit === 'cover' ? 'object-cover' : 'object-contain')} />}
          <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">{formatDuration(video.duration)}</span>
        </Link>
        <div className={cn('absolute left-2 top-2 rounded-md bg-black/60 p-1.5 pb-1', !selected && !props.selecting && 'opacity-0', reveal)}>
          <Checkbox label={`Chọn ${video.name}`} hideLabel checked={selected} onChange={props.onSelect} />
        </div>
        <div className={cn('absolute right-2 top-2 opacity-0', reveal)}>
          <IconButton label="Xem nhanh" icon={Eye} className="bg-black/60 text-white hover:bg-black/80 hover:text-white" onClick={props.onPreview} />
        </div>
      </div>
      <div className="flex-1 py-3 pl-3.5 pr-1.5">
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1">
          <p className="truncate font-semibold" title={video.name}>{video.name}</p>
          <p className="mt-0.5 truncate text-xs tabular-nums text-muted">{video.width}×{video.height}, {video.version_count ?? 1} phiên bản</p>
          </div>
          {props.menu}
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 pr-2">
            <StatusBadge status={video.status} className="min-w-0 shrink" />
            <span className="shrink-0 text-xs tabular-nums text-muted" title={`Nhập lúc ${props.date}`}>{props.date.slice(6, 11)}</span>
        </div>
      </div>
    </li>
  )
}
