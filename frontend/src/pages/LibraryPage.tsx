/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Clapperboard, Eye, Folder, FolderInput, FolderOpen, Grid2x2, List, MoreVertical, Pencil, SlidersHorizontal, Tag, Trash2, Upload, UploadCloud, Video as VideoIcon, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Pager, Panel, Skeleton, StatusBadge, Table, Td, Th } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Segmented, Select } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { ImportDialog } from '@/features/library/ImportDialog'
import { VideoCard } from '@/features/library/VideoCard'
import { useAction, useDebounced, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatBytes, formatDuration } from '@/lib/format'
import { statusInfo, VIDEO_STATUSES } from '@/lib/labels'
import { cn, splitList } from '@/lib/utils'
import type { Facets, Paged, Preset, Video } from '@/types'

const SORTS: [string, string][] = [
  ['created_at:desc', 'Mới nhập trước'],
  ['created_at:asc', 'Cũ nhất trước'],
  ['name:asc', 'Tên A–Z'],
  ['duration:desc', 'Dài nhất'],
  ['duration:asc', 'Ngắn nhất'],
  ['size:desc', 'Dung lượng lớn nhất'],
]

const ORIENTATIONS: [string, string][] = [
  ['', 'Mọi khung hình'],
  ['vertical', 'Dọc'],
  ['horizontal', 'Ngang'],
  ['square', 'Vuông'],
]
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]'

export default function LibraryPage() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem('library-view') === 'list' ? 'list' : 'grid'))
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [editing, setEditing] = useState<Video | null>(null)
  const [bulk, setBulk] = useState<'organize' | 'process' | null>(null)
  const [previewing, setPreviewing] = useState<Video | null>(null)
  const [dropped, setDropped] = useState<File[]>()
  const term = useDebounced(search)
  const { at } = useZone()
  const navigate = useNavigate()
  const confirm = useConfirm()

  const get = (key: string) => params.get(key) ?? ''
  const set = (key: string, value: string) =>
    setParams((current) => {
      if (value) current.set(key, value)
      else current.delete(key)
      if (key !== 'page') current.delete('page')
      return current
    })
  const [sort, order] = (get('sort') || SORTS[0][0]).split(':')
  const page = Number(get('page') || 1)
  const filters = { status: get('status'), tag: get('tag'), orientation: get('orientation'), folder: params.get('folder') }
  const query = useQuery({
    queryKey: ['videos', term, filters, sort, order, page],
    queryFn: () => api.get<Paged<Video>>('/videos', { search: term, ...filters, sort, order, page }),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  })
  const facets = useQuery({ queryKey: ['facets'], queryFn: () => api.get<Facets>('/videos/facets') }).data
  const filtered = Boolean(term || filters.status || filters.tag || filters.orientation || filters.folder)

  const remove = useAction(
    (ids: number[]) => api.post<{ deleted: number[]; failed: { message: string }[] }>('/videos/bulk-delete', { ids }),
    {
      refresh: ['videos', 'facets', 'dashboard'],
      onDone: ({ deleted, failed }) => {
        if (deleted.length) toast.success(`Đã xóa ${deleted.length} video.`)
        if (failed.length) toast.error(`Không xóa được ${failed.length} video.`, { description: failed[0].message })
        setSelected(new Set())
      },
    },
  )
  const askRemove = async (ids: number[]) => {
    const ok = await confirm({
      title: ids.length === 1 ? 'Xóa video này?' : `Xóa ${ids.length} video?`,
      body: 'Bản sao trong ứng dụng, các phiên bản đã xử lý, nội dung và lịch nháp sẽ bị xóa. Tệp gốc nơi bạn đã nhập và bài đã đăng trên Facebook không bị ảnh hưởng.',
      action: 'Xóa',
      danger: true,
    })
    if (ok) remove.mutate(ids)
  }
  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const switchView = (next: 'grid' | 'list') => {
    setView(next)
    localStorage.setItem('library-view', next)
  }
  const videos = query.data?.items ?? []
  const total = facets && Object.values(facets.statuses).reduce((sum, n) => sum + n, 0)
  const statusName = filters.status.split(',').filter(Boolean).map((s) => statusInfo(s).label).join(', ')
  const statusOptions: [string, string][] = [
    ['', 'Mọi trạng thái'],
    ...VIDEO_STATUSES.filter((s) => facets?.statuses[s] || s === filters.status).map((s) => [s, `${statusInfo(s).label} (${facets?.statuses[s] ?? 0})`] as [string, string]),
  ]
  // The dashboard links here with several statuses at once.
  if (filters.status && !statusOptions.some(([value]) => value === filters.status)) statusOptions.push([filters.status, statusName])
  const chips = [
    filters.status && { key: 'status', text: statusName },
    filters.folder && { key: 'folder', text: `Thư mục ${filters.folder}` },
    filters.tag && { key: 'tag', text: `Thẻ ${filters.tag}` },
    filters.orientation && { key: 'orientation', text: ORIENTATIONS.find(([v]) => v === filters.orientation)?.[1] ?? '' },
  ].filter((c): c is { key: string; text: string } => Boolean(c))
  const menu = (video: Video) => (
    <ActionMenu
      trigger={<IconButton label={`Thao tác với ${video.name}`} icon={MoreVertical} />}
      items={[
        { label: 'Xem nhanh', icon: Eye, onSelect: () => setPreviewing(video) },
        { label: 'Mở trong Studio', icon: Clapperboard, onSelect: () => navigate(`/studio/${video.id}`) },
        { label: 'Đổi tên, thẻ, thư mục', icon: Pencil, onSelect: () => setEditing(video) },
        { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void askRemove([video.id]) },
      ]}
    />
  )

  return (
    <>
      <DropTarget onFiles={(files) => (setDropped(files), set('import', '1'))} />
      <PageHeader
        title="Thư viện video"
        note={total === undefined ? undefined : total ? `${total} video trên máy này. Kéo tệp vào bất kỳ đâu trên trang để nhập thêm.` : undefined}
        actions={
          <Button variant="primary" icon={Upload} onClick={() => set('import', '1')}>
            Nhập video
          </Button>
        }
      />
      <div className={cn('grid gap-6', Boolean(facets?.folders.length || facets?.tags.length) && 'xl:grid-cols-[12.5rem_minmax(0,1fr)]')}>
      {Boolean(facets?.folders.length || facets?.tags.length) && (
        <aside className="hidden space-y-6 xl:block" aria-label="Thư mục và thẻ">
          <nav aria-label="Thư mục">
            <p className="mb-1.5 px-2.5 text-xs font-medium text-muted">Thư mục</p>
            <ul className="space-y-0.5">
              {[{ name: '', count: total ?? 0 }, ...facets!.folders].map((f) => {
                const on = (filters.folder ?? '') === f.name
                const Icon = on ? FolderOpen : Folder
                return (
                  <li key={f.name}>
                    <button type="button" aria-current={on || undefined} onClick={() => set('folder', f.name)} className={cn('flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-muted transition-colors hover:bg-raised/70 hover:text-ink', on && 'bg-raised font-medium text-ink')}>
                      <Icon size={16} strokeWidth={1.8} className={cn('shrink-0', on && 'text-accent-soft')} />
                      <span className="min-w-0 flex-1 truncate">{f.name || 'Tất cả video'}</span>
                      <span className="text-xs tabular-nums text-muted">{f.count}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
          {facets!.tags.length > 0 && (
            <div>
              <p className="mb-2 px-2.5 text-xs font-medium text-muted">Thẻ</p>
              <div className="flex flex-wrap gap-1.5 px-1">
                {facets!.tags.slice(0, 40).map((tag) => {
                  const on = filters.tag === tag
                  return <button key={tag} type="button" aria-pressed={on} onClick={() => set('tag', on ? '' : tag)} className={cn('max-w-full truncate rounded-md border px-2 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink', on && 'border-accent bg-accent/15 text-accent-soft')}>{tag}</button>
                })}
              </div>
            </div>
          )}
        </aside>
      )}
      <div className="min-w-0">
      <div className="filter-bar max-sm:[&>select]:w-[calc(50%-0.25rem)]">
        <SearchInput label="Tìm theo tên" value={search} onChange={(v) => (setSearch(v), set('page', ''))} className="w-full sm:w-64" />
        <Select aria-label="Trạng thái" className="w-44" value={filters.status} onChange={(e) => set('status', e.target.value)} options={statusOptions} />
        <Select aria-label="Khung hình" className="w-40" value={filters.orientation} onChange={(e) => set('orientation', e.target.value)} options={ORIENTATIONS} />
        {Boolean(facets?.folders.length) && (
          <Select
            aria-label="Thư mục"
            className="w-40 xl:hidden"
            value={filters.folder ?? ''}
            onChange={(e) => set('folder', e.target.value)}
            options={[['', 'Mọi thư mục'], ...facets!.folders.map((f) => [f.name, `${f.name} (${f.count})`] as [string, string])]}
          />
        )}
        {Boolean(facets?.tags.length) && (
          <Select aria-label="Thẻ" className="w-36 xl:hidden" value={filters.tag} onChange={(e) => set('tag', e.target.value)} options={[['', 'Mọi thẻ'], ...facets!.tags.map((tag) => [tag, tag] as [string, string])]} />
        )}
        <div className="ml-auto flex items-center gap-2 max-sm:w-full max-sm:justify-between">
          <Select aria-label="Sắp xếp" className="w-44" value={`${sort}:${order}`} onChange={(e) => set('sort', e.target.value)} options={SORTS} />
          <Segmented label="Kiểu xem" value={view} onChange={switchView} options={[{ value: 'grid', label: 'Dạng lưới', icon: Grid2x2, iconOnly: true }, { value: 'list', label: 'Dạng danh sách', icon: List, iconOnly: true }]} />
        </div>
      </div>
      {chips.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <button key={chip.key} type="button" onClick={() => set(chip.key, '')} aria-label={`Bỏ lọc ${chip.text}`} className="flex h-7 max-w-full items-center gap-1.5 rounded-md bg-accent/15 px-2 text-xs font-medium text-accent-soft transition-colors hover:bg-accent/25">
              <span className="truncate">{chip.text}</span> <X size={13} className="shrink-0" />
            </button>
          ))}
          <button type="button" onClick={() => (setSearch(''), setParams({}))} className="rounded px-1 text-xs text-muted hover:text-ink">Xóa bộ lọc</button>
        </div>
      )}

      {selected.size > 0 && (
        <div className="sticky top-3 z-10 mb-4 flex animate-pop-in flex-wrap items-center gap-2 rounded-xl border border-accent/50 bg-panel px-4 py-2.5 shadow-pop">
          <span className="mr-auto font-medium tabular-nums">Đã chọn {selected.size} video</span>
          <Button size="sm" icon={SlidersHorizontal} onClick={() => setBulk('process')}>Xử lý hàng loạt</Button>
          <Button size="sm" icon={FolderInput} onClick={() => setBulk('organize')}>Thư mục và thẻ</Button>
          <Button size="sm" variant="danger" icon={Trash2} loading={remove.isPending} onClick={() => void askRemove([...selected])}>Xóa</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Bỏ chọn</Button>
        </div>
      )}

      {query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <div className={GRID}>
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/6] rounded-xl" />)}
        </div>
      ) : !videos.length ? (
        filtered ? (
          <Panel><EmptyState icon={VideoIcon} title="Không có video nào khớp bộ lọc" action={<Button onClick={() => (setSearch(''), setParams({}))}>Xóa bộ lọc</Button>} /></Panel>
        ) : (
          <button type="button" onClick={() => set('import', '1')} className="group flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-panel px-6 py-20 text-center transition-colors hover:border-accent hover:bg-accent/5">
            <UploadCloud size={34} strokeWidth={1.5} className="mb-2 text-accent-soft transition-transform group-hover:-translate-y-1" />
            <span className="text-section font-semibold">Nhập video đầu tiên</span>
            <span className="max-w-md text-muted">Kéo video vào đây hoặc chọn tệp trên máy. Tệp gốc được giữ nguyên.</span>
          </button>
        )
      ) : view === 'grid' ? (
        <ul className={GRID}>
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} date={at(video.created_at)} selected={selected.has(video.id)} selecting={selected.size > 0} onSelect={() => toggle(video.id)} onPreview={() => setPreviewing(video)} menu={menu(video)} />
          ))}
        </ul>
      ) : (
        <Panel flush>
          <Table
            head={
              <>
                <Th>
                  <Checkbox
                    label="Chọn tất cả trong trang"
                    hideLabel
                    checked={videos.every((v) => selected.has(v.id)) || (videos.some((v) => selected.has(v.id)) ? 'indeterminate' : false)}
                    onChange={(all) => setSelected(new Set(all ? videos.map((v) => v.id) : []))}
                  />
                </Th>
                <Th>Tên</Th>
                <Th>Trạng thái</Th>
                <Th>Khung hình</Th>
                <Th right>Phiên bản</Th>
                <Th right>Thời lượng</Th>
                <Th right>Dung lượng</Th>
                <Th>Ngày nhập</Th>
                <Th />
              </>
            }
          >
            {videos.map((video) => (
              <tr key={video.id} className={cn('transition-colors hover:bg-raised/50', selected.has(video.id) && 'bg-accent/10 hover:bg-accent/15')}>
                <Td><Checkbox label={`Chọn ${video.name}`} hideLabel checked={selected.has(video.id)} onChange={() => toggle(video.id)} /></Td>
                <Td>
                  <Link to={`/studio/${video.id}`} className="flex items-center gap-3 hover:underline">
                    <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} fit="cover" className="h-12 w-9" />
                    <span className="max-w-xs truncate font-medium">{video.name}</span>
                  </Link>
                </Td>
                <Td><StatusBadge status={video.status} /></Td>
                <Td className="whitespace-nowrap text-muted">{video.width}×{video.height} ({video.aspect_ratio})</Td>
                <Td right>{video.version_count ?? 1}</Td>
                <Td right>{formatDuration(video.duration)}</Td>
                <Td right>{formatBytes(video.size)}</Td>
                <Td className="whitespace-nowrap text-muted">{at(video.created_at)}</Td>
                <Td>{menu(video)}</Td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
      {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={(p) => set('page', String(p))} />}
      </div>
      </div>

      <ImportDialog open={params.has('import')} dropped={dropped} onClose={() => (setDropped(undefined), set('import', ''))} />
      {previewing && <PreviewDialog video={previewing} date={at(previewing.created_at)} onClose={() => setPreviewing(null)} />}
      {editing && <EditDialog key={editing.id} video={editing} folders={facets?.folders.map((f) => f.name) ?? []} onClose={() => setEditing(null)} />}
      {bulk === 'organize' && <OrganizeDialog ids={[...selected]} onClose={() => (setBulk(null), setSelected(new Set()))} />}
      {bulk === 'process' && <BulkProcessDialog ids={[...selected]} onClose={() => (setBulk(null), setSelected(new Set()))} />}
    </>
  )
}

/** Files can be dropped anywhere on the page; dialogs handle their own drops. */
function DropTarget({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  useEffect(() => {
    let depth = 0
    const wanted = (event: DragEvent) => event.dataTransfer?.types.includes('Files') && !document.querySelector('[role=dialog]')
    const enter = (event: DragEvent) => {
      if (wanted(event) && ++depth === 1) setOver(true)
    }
    const leave = (event: DragEvent) => {
      if (!wanted(event) || --depth > 0) return
      depth = 0
      setOver(false)
    }
    // Without this the browser would navigate to the dropped file.
    const hold = (event: DragEvent) => event.dataTransfer?.types.includes('Files') && event.preventDefault()
    const drop = (event: DragEvent) => {
      hold(event)
      depth = 0
      setOver(false)
      if (wanted(event) && event.dataTransfer?.files.length) onFiles([...event.dataTransfer.files])
    }
    const pairs = [['dragenter', enter], ['dragleave', leave], ['dragover', hold], ['drop', drop]] as const
    pairs.forEach(([name, handler]) => window.addEventListener(name, handler))
    return () => pairs.forEach(([name, handler]) => window.removeEventListener(name, handler))
  }, [onFiles])
  if (!over) return null
  return (
    <div className="pointer-events-none fixed inset-3 z-50 flex animate-fade-in flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-accent bg-canvas/90">
      <UploadCloud size={40} strokeWidth={1.5} className="text-accent-soft" />
      <p className="text-section font-semibold">Thả video để nhập vào thư viện</p>
    </div>
  )
}

function PreviewDialog({ video, date, onClose }: { video: Video; date: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false)
  const facts: [string, string][] = [
    ['Khung hình', `${video.width}×${video.height} (${video.aspect_ratio})`],
    ['Thời lượng', formatDuration(video.duration)],
    ['Tốc độ khung hình', `${Math.round(video.fps * 100) / 100} fps`],
    ['Mã hóa', [video.video_codec, video.audio_codec || 'không có tiếng'].join(', ')],
    ['Dung lượng', formatBytes(video.size)],
    ['Phiên bản', String(video.version_count ?? 1)],
    ['Thư mục', video.folder || 'Chưa xếp'],
    ['Thẻ', video.tags.join(', ') || 'Chưa có'],
    ['Ngày nhập', date],
  ]
  return (
    <Dialog open onClose={onClose} size="lg" title={video.name} footer={<Button asChild variant="primary"><Link to={`/studio/${video.id}`}><Clapperboard size={15} /> Mở trong Studio</Link></Button>}>
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-lg bg-black">
          {failed ? <p className="p-6 text-center text-support text-white/80">Trình duyệt không phát được định dạng này. Mở Studio để tạo phiên bản MP4.</p> : <video src={`/api/videos/${video.id}/file`} controls autoPlay playsInline className="max-h-[60vh] w-full" onError={() => setFailed(true)} />}
        </div>
        <dl className="space-y-3 text-support">
          <div><dt className="mb-1 text-muted">Trạng thái</dt><dd><StatusBadge status={video.status} /></dd></div>
          {facts.map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="[overflow-wrap:anywhere]">{value}</dd></div>)}
        </dl>
      </div>
    </Dialog>
  )
}

function EditDialog({ video, folders, onClose }: { video: Video; folders: string[]; onClose: () => void }) {
  const [name, setName] = useState(video.name)
  const [folder, setFolder] = useState(video.folder)
  const [tags, setTags] = useState(video.tags.join(', '))
  const save = useAction(() => api.patch(`/videos/${video.id}`, { name, folder, tags: splitList(tags) }), {
    success: 'Đã lưu.',
    refresh: ['videos', 'facets', 'video'],
    onDone: onClose,
  })
  return (
    <Dialog open onClose={onClose} title="Thông tin video" size="sm" footer={<Button variant="primary" loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="space-y-4">
        <Field label="Tên"><Input value={name} maxLength={300} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Thư mục"><Input list="folders" value={folder} maxLength={200} onChange={(e) => setFolder(e.target.value)} /></Field>
        <datalist id="folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        <Field label="Thẻ" hint="Cách nhau bằng dấu phẩy"><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
      </div>
    </Dialog>
  )
}

function OrganizeDialog({ ids, onClose }: { ids: number[]; onClose: () => void }) {
  const [folder, setFolder] = useState('')
  const [tags, setTags] = useState('')
  const save = useAction(() => api.post('/videos/bulk-update', { ids, folder: folder.trim() || null, add_tags: splitList(tags) }), {
    success: `Đã cập nhật ${ids.length} video.`,
    refresh: ['videos', 'facets'],
    onDone: onClose,
  })
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={`Sắp xếp ${ids.length} video`}
      footer={<Button variant="primary" loading={save.isPending} disabled={!folder.trim() && !tags.trim()} onClick={() => save.mutate(undefined)}><Tag size={15} />Áp dụng</Button>}
    >
      <div className="space-y-4">
        <Field label="Chuyển vào thư mục" hint="Để trống nếu không đổi"><Input value={folder} onChange={(e) => setFolder(e.target.value)} /></Field>
        <Field label="Thêm thẻ" hint="Cách nhau bằng dấu phẩy. Thẻ cũ được giữ lại."><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
      </div>
    </Dialog>
  )
}

function BulkProcessDialog({ ids, onClose }: { ids: number[]; onClose: () => void }) {
  const presets = useQuery({ queryKey: ['presets'], queryFn: () => api.get<Preset[]>('/presets') }).data?.filter((p) => p.width) ?? []
  const [preset, setPreset] = useState('facebook_reels')
  const [fit, setFit] = useState('blur')
  const [loudness, setLoudness] = useState(true)
  const run = useAction(
    async () => {
      const chosen = presets.find((p) => p.id === preset)!
      const body = { preset, width: chosen.width, height: chosen.height, fps: chosen.fps, container: chosen.container, fit, normalize_loudness: loudness }
      const results = await Promise.allSettled(ids.map((id) => api.post(`/videos/${id}/process`, body)))
      return results.filter((r) => r.status === 'rejected').length
    },
    {
      success: (failed) => (failed ? `Đã xếp hàng ${ids.length - failed} video, ${failed} video bị từ chối.` : `Đã xếp hàng ${ids.length} video.`),
      refresh: ['videos', 'tasks'],
      onDone: onClose,
    },
  )
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={`Xử lý ${ids.length} video`}
      description="Mỗi video có thêm một phiên bản mới. Bản gốc được giữ nguyên."
      footer={<Button variant="primary" loading={run.isPending} disabled={!presets.length} onClick={() => run.mutate(undefined)}>Bắt đầu</Button>}
    >
      <div className="space-y-4">
        <Field label="Preset"><Select value={preset} onChange={(e) => setPreset(e.target.value)} options={presets.map((p) => [p.id, `${p.name} (${p.width}×${p.height})`])} /></Field>
        <Field label="Khi khác tỷ lệ">
          <Select value={fit} onChange={(e) => setFit(e.target.value)} options={[['blur', 'Giữ trọn hình, nền mờ'], ['crop', 'Cắt cho đầy khung'], ['pad', 'Giữ trọn hình, nền đen']]} />
        </Field>
        <Checkbox label="Chuẩn hóa âm lượng" checked={loudness} onChange={setLoudness} />
      </div>
    </Dialog>
  )
}
