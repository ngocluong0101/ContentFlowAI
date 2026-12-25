/** Three areas: library, preview with tools, content. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Clapperboard, Download, MoreVertical, PanelLeft, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Panel, RowsSkeleton, Skeleton, StatusBadge, Tabs } from '@/components/ui/display'
import { SearchInput } from '@/components/ui/form'
import { ActionMenu, useConfirm } from '@/components/ui/overlay'
import { TaskList } from '@/components/TaskList'
import { VideoThumb } from '@/components/VideoThumb'
import { ContentPanel } from '@/features/studio/ContentPanel'
import { Player, type CropRect } from '@/features/studio/Player'
import { ProcessPanel } from '@/features/studio/ProcessPanel'
import { SubtitlePanel } from '@/features/studio/SubtitlePanel'
import { useAction, useDebounced, useHotkey, useTasks, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatBytes, formatDuration } from '@/lib/format'
import { cn, downloadUrl } from '@/lib/utils'
import type { Content, Paged, Segment, SubtitleStyle, Video, VideoDetail } from '@/types'

export default function StudioPage() {
  const { videoId } = useParams()
  const id = Number(videoId)
  const [search, setSearch] = useState('')
  const [rail, setRail] = useState(true)
  const term = useDebounced(search)
  const list = useQuery({ queryKey: ['videos', 'studio', term], queryFn: () => api.get<Paged<Video>>('/videos', { search: term, page_size: 60 }), refetchInterval: 15_000 }).data?.items
  if (!videoId)
    return (
      <>
        <PageHeader title="Studio nội dung" note="Chọn một video để xem trước, xử lý và soạn nội dung." />
        <Panel flush>
          {!list ? <RowsSkeleton /> : list.length ? <VideoList videos={list} /> : (
            <EmptyState icon={Clapperboard} title="Chưa có video để làm việc" action={<Button asChild variant="primary"><Link to="/library?import=1">Nhập video</Link></Button>} />
          )}
        </Panel>
      </>
    )
  return (
    <div className={cn('grid grid-cols-1 gap-4 xl:h-[calc(100vh-6.5rem)]', rail ? 'xl:grid-cols-[230px_minmax(0,1fr)_430px]' : 'xl:grid-cols-[minmax(0,1fr)_430px]')}>
      {rail && (
        <aside className="hidden min-h-0 flex-col rounded-lg border bg-panel xl:flex">
          <div className="p-2.5"><SearchInput label="Tìm video" value={search} onChange={setSearch} /></div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t">{list ? <VideoList videos={list} active={id} compact /> : <RowsSkeleton />}</div>
        </aside>
      )}
      <Workspace key={id} id={id} onRail={() => setRail(!rail)} />
    </div>
  )
}

const VideoList = ({ videos, active, compact }: { videos: Video[]; active?: number; compact?: boolean }) => (
  <ul className="divide-y">
    {videos.map((video) => (
      <li key={video.id}>
        <Link to={`/studio/${video.id}`} aria-current={video.id === active ? 'page' : undefined} className={cn('flex items-center gap-3 px-3 py-2.5 hover:bg-raised', video.id === active && 'bg-accent/10')}>
          <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} className={compact ? 'h-12 w-9' : 'h-14 w-14'} />
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="block truncate">{video.name}</span>
            <StatusBadge status={video.status} />
          </span>
          {!compact && <span className="text-xs tabular-nums text-muted">{formatDuration(video.duration)}</span>}
        </Link>
      </li>
    ))}
  </ul>
)

function Workspace({ id, onRail }: { id: number; onRail: () => void }) {
  const client = useQueryClient()
  const video = useQuery({ queryKey: ['video', id], queryFn: () => api.get<VideoDetail>(`/videos/${id}`) })
  const content = useQuery({ queryKey: ['content', id], queryFn: () => api.post<Content>(`/videos/${id}/content`) })
  const tasks = useTasks(id).data
  const active = tasks?.filter((t) => t.status === 'queued' || t.status === 'running').length
  const before = useRef<number | undefined>(undefined)
  useEffect(() => {
    // A finished task may have added a version, subtitles or a new video.
    if (before.current !== undefined && active !== undefined && active < before.current)
      for (const key of ['video', 'videos', 'render', 'content']) void client.invalidateQueries({ queryKey: [key] })
    before.current = active
  }, [active, client])
  const error = video.error ?? content.error
  if (error) return <Panel className="xl:col-span-2"><ErrorState error={error} onRetry={() => (void video.refetch(), void content.refetch())} /></Panel>
  if (!video.data || !content.data) return <><Skeleton className="min-h-96" /><Skeleton className="min-h-96" /></>
  return (
    <>
      <MediaArea video={video.data} tasks={tasks} active={active ?? 0} usedVersion={content.data.version_id} onRail={onRail} />
      <section className="min-h-[32rem] rounded-lg border bg-panel xl:min-h-0" aria-label="Nội dung"><ContentPanel video={video.data} content={content.data} /></section>
    </>
  )
}

function MediaArea(props: { video: VideoDetail; tasks: ReturnType<typeof useTasks>['data']; active: number; usedVersion: number; onRail: () => void }) {
  const { video } = props
  const { at } = useZone()
  const confirm = useConfirm()
  const player = useRef<HTMLVideoElement>(null)
  const [tab, setTab] = useState('process')
  const [versionId, setVersionId] = useState(props.usedVersion)
  const [crop, setCrop] = useState<CropRect | null>(null)
  const saved = useMemo(() => JSON.stringify([video.segments, video.subtitle_style]), [video.segments, video.subtitle_style])
  const [subtitles, setSubtitles] = useState<[Segment[], SubtitleStyle]>([video.segments, video.subtitle_style])
  const [base, setBase] = useState(saved)
  if (base !== saved) {
    // The server copy changed (saved, imported or transcribed): show it.
    setBase(saved)
    setSubtitles([video.segments, video.subtitle_style])
  }
  const version = video.versions.find((v) => v.id === versionId) ?? video.versions[0]
  const thumbnail = useAction(() => api.post(`/videos/${video.id}/thumbnail`, { at: player.current?.currentTime ?? 0 }), { success: 'Đã đổi ảnh bìa trong thư viện.', refresh: ['video', 'videos'] })
  const remove = useAction((id: number) => api.delete(`/videos/${video.id}/versions/${id}`), { success: 'Đã xóa phiên bản.', refresh: ['video', 'content'], onDone: () => setVersionId(props.usedVersion) })
  useHotkey(' ', (event) => {
    const target = event.target as HTMLElement
    if (target.closest('button,a,summary,video,[role=tab]')) return (target.closest('button,a,summary,[role=tab]') as HTMLElement | null)?.click()
    if (player.current) void (player.current.paused ? player.current.play() : player.current.pause())
  })

  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-4" aria-label="Video">
      <div className="flex items-center gap-2">
        <IconButton label="Ẩn hoặc hiện danh sách video" icon={PanelLeft} className="hidden xl:inline-flex" onClick={props.onRail} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{video.name}</h1>
          <p className="truncate text-xs text-muted">{version.width}×{version.height} ({version.aspect_ratio}), {formatDuration(version.duration)}, {Math.round(version.fps * 100) / 100} fps, {version.video_codec}{version.audio_codec ? ` + ${version.audio_codec}` : ', không có tiếng'}, {formatBytes(version.size)}</p>
        </div>
        <ActionMenu
          trigger={<IconButton label="Thao tác với phiên bản" icon={MoreVertical} />}
          items={[
            { label: 'Lấy khung hình này làm ảnh bìa', icon: Camera, onSelect: () => thumbnail.mutate(undefined) },
            { label: 'Tải phiên bản này', icon: Download, onSelect: () => downloadUrl(`/api/videos/${video.id}/file?version_id=${version.id}&download=true`) },
          ]}
        />
      </div>
      <Player video={video} versionId={version.id} player={player} crop={tab === 'process' ? crop : null} segments={version.kind === 'original' ? subtitles[0] : []} style={subtitles[1]} />
      <div className="min-h-80 flex-1 rounded-lg border bg-panel xl:min-h-0">
        <Tabs
          keepMounted
          className="h-full"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'process', label: 'Xử lý', content: <ProcessPanel key={version.id} video={video} versionId={version.id} player={player} crop={crop} onCrop={setCrop} /> },
            { id: 'subtitles', label: 'Phụ đề', badge: subtitles[0].length, content: <SubtitlePanel video={video} player={player} segments={subtitles[0]} style={subtitles[1]} dirty={JSON.stringify(subtitles) !== saved} onChange={(segments, style) => setSubtitles([segments, style])} /> },
            {
              id: 'versions',
              label: 'Phiên bản',
              badge: video.versions.length,
              content: (
                <ul className="divide-y">
                  {video.versions.map((v) => (
                    <li key={v.id} className={cn('flex items-center gap-2 px-4 py-3', v.id === version.id && 'bg-accent/10')}>
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => (setVersionId(v.id), setCrop(null))}>
                        <span className="block truncate font-medium">{v.label}</span>
                        <span className="text-xs text-muted">{v.width}×{v.height}, {formatDuration(v.duration)}, {formatBytes(v.size)}, {at(v.created_at)}{v.id === props.usedVersion && ', dùng để đăng'}</span>
                      </button>
                      <IconButton label="Tải xuống" icon={Download} onClick={() => downloadUrl(`/api/videos/${video.id}/file?version_id=${v.id}&download=true`)} />
                      {v.kind !== 'original' && <IconButton label="Xóa phiên bản" icon={Trash2} onClick={() => void confirm({ title: 'Xóa phiên bản này?', body: v.label, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(v.id))} />}
                    </li>
                  ))}
                </ul>
              ),
            },
            { id: 'tasks', label: 'Tác vụ', badge: props.active, content: <TaskList tasks={props.tasks} /> },
          ]}
        />
      </div>
    </section>
  )
}
