/** Media library, preview with timeline, and the properties inspector. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Clapperboard, Download, ImageDown, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Trash2, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Resizer } from '@/components/Resizer'
import { TaskList } from '@/components/TaskList'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, PageHeader, Panel, Progress, RowsSkeleton, Skeleton, StatusBadge } from '@/components/ui/display'
import { SearchInput, Segmented, Select } from '@/components/ui/form'
import { ActionMenu, Tip, useConfirm } from '@/components/ui/overlay'
import { ClipPanel } from '@/features/studio/ClipPanel'
import { useClipEditor } from '@/features/studio/clipEditor'
import { Inspector } from '@/features/studio/Inspector'
import { Player, type CropRect } from '@/features/studio/Player'
import { ProcessPanel } from '@/features/studio/ProcessPanel'
import { SubtitlePanel } from '@/features/studio/SubtitlePanel'
import { Timeline } from '@/features/studio/Timeline'
import type { Part } from '@/features/studio/time'
import { useAction, useDebounced, useHotkey, useStored, useTasks, useZone } from '@/hooks/data'
import { api, withQuery } from '@/lib/api'
import { formatBytes, formatDuration } from '@/lib/format'
import { TASK_KINDS } from '@/lib/labels'
import { cn, downloadUrl } from '@/lib/utils'
import type { Content, Paged, Segment, SubtitleStyle, Task, Video, VideoDetail } from '@/types'

const card = 'overflow-hidden rounded-xl border bg-panel shadow-card'

export default function StudioPage() {
  const { videoId } = useParams()
  const id = Number(videoId)
  const [search, setSearch] = useState('')
  const [rail, setRail] = useStored<boolean>('studio-media', true)
  const [width, setWidth] = useStored<number>('studio-media-width', 232)
  const term = useDebounced(search)
  const videoQuery = useQuery({
    queryKey: ['videos', 'studio', term],
    queryFn: () => api.get<Paged<Video>>('/videos', { search: term, page_size: 60 }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })
  const list = videoQuery.data?.items
  if (!videoId && videoQuery.error && !list) {
    return <ErrorState error={videoQuery.error} onRetry={() => void videoQuery.refetch()} />
  }
  if (!videoId) return <Chooser videos={list} search={search} onSearch={setSearch} />
  return (
    <div className="flex min-h-0 flex-col gap-3 xl:h-full xl:flex-row xl:gap-0">
      {rail ? (
        <>
          <aside className={cn(card, 'hidden min-h-0 shrink-0 flex-col xl:flex')} style={{ width }} aria-label="Thư viện media">
            <div className="flex items-center gap-1 py-2 pl-4 pr-2">
              <h2 className="flex-1 truncate font-semibold">Media</h2>
              <IconButton label="Ẩn thư viện media" icon={PanelLeftClose} onClick={() => setRail(false)} />
            </div>
            <div className="px-3 pb-3"><SearchInput label="Tìm video" value={search} onChange={setSearch} /></div>
            <div className="relative min-h-0 flex-1 overflow-y-auto border-t p-1.5">
              {!list ? <RowsSkeleton /> : (
                <ul className="space-y-0.5">
                  {list.map((video) => (
                    <li key={video.id}>
                      <Link to={`/studio/${video.id}`} aria-current={video.id === id ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-raised/70', video.id === id && 'bg-raised hover:bg-raised')}>
                        <span className="relative shrink-0">
                          <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} fit="cover" className={cn('h-14 w-10', video.id === id && 'ring-2 ring-accent')} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-support font-medium leading-snug">{video.name}</span>
                          <span className="mt-1 flex items-center gap-1.5"><StatusBadge status={video.status} /></span>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {!list.length && <li className="px-3 py-8 text-center text-support text-muted">Không có video nào khớp.</li>}
                </ul>
              )}
            </div>
            <div className="border-t p-2"><Button asChild size="sm" variant="ghost" className="w-full"><Link to="/library?import=1"><Upload size={14} /> Nhập video</Link></Button></div>
          </aside>
          <Resizer label="Độ rộng thư viện media" value={width} min={184} max={360} side="left" onChange={setWidth} />
        </>
      ) : (
        <div className="hidden shrink-0 pr-2 xl:block"><IconButton label="Hiện thư viện media" icon={PanelLeftOpen} variant="secondary" className="h-9 w-9" onClick={() => setRail(true)} /></div>
      )}
      <Workspace key={id} id={id} />
    </div>
  )
}

function Chooser({ videos, search, onSearch }: { videos: Video[] | undefined; search: string; onSearch: (text: string) => void }) {
  const empty = videos?.length === 0 && !search
  const importAction = <Button asChild variant="primary"><Link to="/library?import=1"><Upload size={15} /> Nhập video</Link></Button>
  return (
    <>
      <PageHeader title="Studio nội dung" note="Chọn một video để xem trước, xử lý và soạn nội dung." actions={!empty && importAction} />
      <SearchInput label="Tìm video" value={search} onChange={onSearch} className="mb-5 max-w-sm" />
      {!videos ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : videos.length ? (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {videos.map((video) => (
            <li key={video.id}>
              <Link to={`/studio/${video.id}`} className="flex items-center gap-4 rounded-xl border bg-panel p-3 shadow-card transition-colors hover:border-line-strong hover:bg-raised/60">
                <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} fit="cover" className="h-20 w-14 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{video.name}</span>
                  <span className="mb-2 block text-xs tabular-nums text-muted">{formatDuration(video.duration)}, {video.width}×{video.height}</span>
                  <StatusBadge status={video.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Panel>
          <EmptyState icon={Clapperboard} title={search ? 'Không có video nào khớp' : 'Chưa có video để làm việc'} action={search ? <Button onClick={() => onSearch('')}>Xóa tìm kiếm</Button> : importAction}>
            {!search && 'Nhập video từ máy để cắt, tạo phụ đề và viết nội dung. Tệp gốc vẫn được giữ nguyên.'}
          </EmptyState>
        </Panel>
      )}
    </>
  )
}

function Workspace({ id }: { id: number }) {
  const client = useQueryClient()
  const video = useQuery({ queryKey: ['video', id], queryFn: () => api.get<VideoDetail>(`/videos/${id}`) })
  const content = useQuery({ queryKey: ['content', id], queryFn: () => api.post<Content>(`/videos/${id}/content`) })
  const tasks = useTasks(id).data
  const active = tasks?.filter((t) => t.status === 'queued' || t.status === 'running').length
  const before = useRef<number | undefined>(undefined)
  useEffect(() => {
    // A finished task may have added a version, subtitles or a new video.
    if (before.current !== undefined && active !== undefined && active < before.current)
      for (const key of ['video', 'videos', 'render', 'content', 'clips', 'clip-suggestions']) void client.invalidateQueries({ queryKey: [key] })
    before.current = active
  }, [active, client])
  const error = video.error ?? content.error
  if (error) return <Panel className="flex-1"><ErrorState error={error} onRetry={() => (void video.refetch(), void content.refetch())} /></Panel>
  if (!video.data || !content.data) return <><Skeleton className="min-h-96 flex-1 rounded-xl" /><Skeleton className="min-h-96 rounded-xl xl:ml-3 xl:w-[440px]" /></>
  return <Editor video={video.data} content={content.data} tasks={tasks} active={active ?? 0} />
}

function Editor({ video, content, tasks, active }: { video: VideoDetail; content: Content; tasks: Task[] | undefined; active: number }) {
  const confirm = useConfirm()
  const player = useRef<HTMLVideoElement>(null)
  const [panel, setPanel] = useState(() => new URLSearchParams(window.location.search).get('panel') ?? 'content')
  const [width, setWidth] = useStored<number>('studio-inspector-width', 468)
  const [tool, setTool] = useState<'process' | 'versions' | 'tasks'>('process')
  const [versionId, setVersionId] = useState(content.version_id)
  const [crop, setCrop] = useState<CropRect | null>(null)
  const [parts, setParts] = useState<Part[]>([])
  const clip = useClipEditor()
  const clipping = panel === 'clips' && clip.form !== null
  const saved = useMemo(() => JSON.stringify([video.segments, video.subtitle_style]), [video.segments, video.subtitle_style])
  const [subtitles, setSubtitles] = useState<[Segment[], SubtitleStyle]>([video.segments, video.subtitle_style])
  const [base, setBase] = useState(saved)
  if (base !== saved) {
    // The server copy changed (saved, imported or transcribed): show it.
    setBase(saved)
    setSubtitles([video.segments, video.subtitle_style])
  }
  const original = video.versions.find((v) => v.kind === 'original') ?? video.versions[0]
  // Clip times count in the original, so that is what the player shows while editing one.
  const chosen = video.versions.find((v) => v.id === versionId) ?? video.versions[0]
  const version = panel === 'clips' ? original : chosen
  const src = `/api/videos/${video.id}/file?version_id=${version.id}`
  const running = tasks?.find((t) => t.status === 'running') ?? tasks?.find((t) => t.status === 'queued')
  const choose = (next: number) => {
    setVersionId(next)
    setCrop(null)
    setParts([])
  }
  const thumbnail = useAction(() => api.post(`/videos/${video.id}/thumbnail`, { at: player.current?.currentTime ?? 0 }), { success: 'Đã đổi ảnh bìa trong thư viện.', refresh: ['video', 'videos'] })
  const remove = useAction((id: number) => api.delete(`/videos/${video.id}/versions/${id}`), { success: 'Đã xóa phiên bản.', refresh: ['video', 'content', 'videos'], onDone: () => choose(content.version_id) })
  const askRemove = async (id: number, label: string) => {
    if (await confirm({ title: 'Xóa phiên bản này?', body: label, action: 'Xóa', danger: true })) remove.mutate(id)
  }
  const download = (id: number) => downloadUrl(`/api/videos/${video.id}/file?version_id=${id}&download=true`)
  useHotkey(' ', (event) => {
    const target = event.target as HTMLElement
    if (target.closest('button,a,summary,[role=tab]')) return (target.closest('button,a,summary,[role=tab]') as HTMLElement | null)?.click()
    if (player.current) void (player.current.paused ? player.current.play() : player.current.pause())
  })

  return (
    <>
      <section className={cn(card, 'flex min-w-0 flex-col xl:min-h-0 xl:flex-1')} aria-label="Xem trước video">
        <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold" title={video.name}>{video.name}</h1>
            <p className="truncate text-xs tabular-nums text-muted" title={[version.video_codec, version.audio_codec || 'không có tiếng'].join(', ')}>
              {version.width}×{version.height} ({version.aspect_ratio}), {formatDuration(version.duration)}, {Math.round(version.fps * 100) / 100} fps, {formatBytes(version.size)}
            </p>
          </div>
          {video.versions.length > 1 && panel !== 'clips' ? (
            <Select aria-label="Phiên bản đang xem" className="w-44 min-w-24 shrink" value={version.id} onChange={(e) => choose(Number(e.target.value))} options={video.versions.map((v) => [v.id, `${v.label}${v.id === content.version_id ? ' (dùng để đăng)' : ''}`])} />
          ) : (
            <Badge>{version.label}</Badge>
          )}
          <ActionMenu
            trigger={<IconButton label="Thao tác với phiên bản" icon={MoreHorizontal} />}
            items={[
              { label: 'Lấy khung hình này làm ảnh bìa', icon: Camera, onSelect: () => thumbnail.mutate(undefined) },
              { label: 'Lưu khung hình thành ảnh', icon: ImageDown, onSelect: () => downloadUrl(withQuery(`/api/videos/${video.id}/frame`, { at: player.current?.currentTime ?? 0, version_id: version.id })) },
              { label: 'Tải phiên bản này', icon: Download, onSelect: () => download(version.id) },
            ]}
          />
        </div>
        {running && (
          <button type="button" onClick={() => (setPanel('video'), setTool('tasks'))} className="flex shrink-0 items-center gap-4 border-b bg-info/5 px-4 py-2 text-left transition-colors hover:bg-info/10">
            <span className="text-support font-medium text-info">{TASK_KINDS[running.kind] ?? running.kind}{running.status === 'queued' && ', đang chờ tới lượt'}</span>
            <span className="min-w-24 flex-1">{running.status === 'running' && <Progress value={running.progress} label="Tiến độ tác vụ" />}</span>
          </button>
        )}
        <div className="h-[58vh] min-h-0 xl:h-auto xl:flex-1">
          <Player video={video} versionId={version.id} player={player} crop={clipping ? clip.form!.recipe.crop : panel === 'video' ? crop : null} segments={version.kind === 'original' ? subtitles[0] : []} style={subtitles[1]} />
        </div>
        <Timeline src={src} duration={version.duration} player={player} parts={clipping ? clip.form!.parts : panel === 'clips' ? [] : parts} onParts={clipping ? (next) => clip.set({ parts: next }, 'timeline') : setParts} segments={version.kind === 'original' ? subtitles[0] : []} onSegment={() => setPanel('subtitles')} />
      </section>
      <Resizer label="Độ rộng bảng thuộc tính" value={width} min={380} max={680} side="right" onChange={setWidth} />
      <Inspector
        video={video}
        content={content}
        panel={panel}
        onPanel={setPanel}
        width={width}
        subtitleCount={subtitles[0].length}
        activeTasks={active}
        subtitles={<SubtitlePanel video={video} player={player} segments={subtitles[0]} style={subtitles[1]} dirty={JSON.stringify(subtitles) !== saved} onChange={(segments, style) => setSubtitles([segments, style])} />}
        unsaved={clip.dirty || JSON.stringify(subtitles) !== saved}
        clips={<ClipPanel video={video} player={player} editor={clip} tasks={tasks} subtitlesDirty={JSON.stringify(subtitles) !== saved} onSubtitles={() => setPanel('subtitles')} />}
        tools={
          <div className="p-5">
            <Segmented className="mb-5 flex" label="Công cụ video" value={tool} onChange={setTool} options={[{ value: 'process', label: 'Xử lý' }, { value: 'versions', label: `Phiên bản (${video.versions.length})` }, { value: 'tasks', label: active ? `Tác vụ (${active})` : 'Tác vụ' }]} />
            <div className={cn(tool !== 'process' && 'hidden')}>
              <ProcessPanel key={chosen.id} video={video} versionId={chosen.id} player={player} crop={crop} onCrop={setCrop} parts={parts} onParts={setParts} onQueued={() => setTool('tasks')} />
            </div>
            {tool === 'versions' && <Versions video={video} current={chosen.id} used={content.version_id} onChoose={choose} onDownload={download} onRemove={(id, label) => void askRemove(id, label)} />}
            {tool === 'tasks' && <div className="overflow-hidden rounded-lg border"><TaskList tasks={tasks} /></div>}
          </div>
        }
      />
    </>
  )
}

function Versions(props: { video: VideoDetail; current: number; used: number; onChoose: (id: number) => void; onDownload: (id: number) => void; onRemove: (id: number, label: string) => void }) {
  const { at } = useZone()
  return (
    <ul className="space-y-2">
      {props.video.versions.map((v) => (
        <li key={v.id} className={cn('flex items-center gap-1 rounded-lg border pr-2 transition-colors hover:border-line-strong', v.id === props.current && 'border-accent bg-accent/5 hover:border-accent')}>
          <button type="button" aria-pressed={v.id === props.current} className="min-w-0 flex-1 px-3.5 py-3 text-left" onClick={() => props.onChoose(v.id)}>
            <span className="flex items-center gap-2"><span className="truncate font-medium">{v.label}</span>{v.id === props.used && <Badge tone="accent">Dùng để đăng</Badge>}</span>
            <span className="mt-0.5 block text-xs leading-relaxed tabular-nums text-muted">{v.width}×{v.height}, {formatDuration(v.duration)}, {formatBytes(v.size)}, {at(v.created_at)}</span>
          </button>
          <IconButton label="Tải xuống" icon={Download} onClick={() => props.onDownload(v.id)} />
          {v.kind !== 'original' && <IconButton label="Xóa phiên bản" icon={Trash2} onClick={() => props.onRemove(v.id, v.label)} />}
          {v.kind === 'original' && <Tip text="Bản gốc luôn được giữ"><span className="px-2 text-xs text-muted" tabIndex={0}>Gốc</span></Tip>}
        </li>
      ))}
    </ul>
  )
}
