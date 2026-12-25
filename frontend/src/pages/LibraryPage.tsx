/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Clapperboard, FolderInput, Grid2x2, List, MoreVertical, Pencil, SlidersHorizontal, Tag, Trash2, Upload, Video as VideoIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Pager, Panel, Skeleton, StatusBadge, Table, Td, Th } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Select } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { ImportDialog } from '@/features/library/ImportDialog'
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

export default function LibraryPage() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [view, setView] = useState(() => localStorage.getItem('library-view') ?? 'grid')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [editing, setEditing] = useState<Video | null>(null)
  const [bulk, setBulk] = useState<'organize' | 'process' | null>(null)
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
  const switchView = (next: string) => {
    setView(next)
    localStorage.setItem('library-view', next)
  }
  const videos = query.data?.items ?? []
  const menu = (video: Video) => (
    <ActionMenu
      trigger={<IconButton label={`Thao tác với ${video.name}`} icon={MoreVertical} />}
      items={[
        { label: 'Mở trong Studio', icon: Clapperboard, onSelect: () => navigate(`/studio/${video.id}`) },
        { label: 'Đổi tên, thẻ, thư mục', icon: Pencil, onSelect: () => setEditing(video) },
        { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void askRemove([video.id]) },
      ]}
    />
  )

  return (
    <>
      <PageHeader
        title="Thư viện video"
        actions={
          <Button variant="primary" icon={Upload} onClick={() => set('import', '1')}>
            Nhập video
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput label="Tìm theo tên" value={search} onChange={(v) => (setSearch(v), set('page', ''))} className="w-full sm:w-64" />
        <Select
          aria-label="Trạng thái"
          className="w-44"
          value={filters.status}
          onChange={(e) => set('status', e.target.value)}
          options={[
            ['', 'Mọi trạng thái'],
            ...VIDEO_STATUSES.filter((s) => facets?.statuses[s] || s === filters.status).map(
              (s) => [s, `${statusInfo(s).label} (${facets?.statuses[s] ?? 0})`] as [string, string],
            ),
          ]}
        />
        <Select
          aria-label="Khung hình"
          className="w-44"
          value={filters.orientation}
          onChange={(e) => set('orientation', e.target.value)}
          options={[
            ['', 'Mọi khung hình'],
            ['vertical', 'Dọc'],
            ['horizontal', 'Ngang'],
            ['square', 'Vuông'],
          ]}
        />
        {Boolean(facets?.folders.length) && (
          <Select
            aria-label="Thư mục"
            className="w-40"
            value={filters.folder ?? ''}
            onChange={(e) => set('folder', e.target.value)}
            options={[['', 'Mọi thư mục'], ...facets!.folders.map((f) => [f.name, `${f.name} (${f.count})`] as [string, string])]}
          />
        )}
        {Boolean(facets?.tags.length) && (
          <Select
            aria-label="Thẻ"
            className="w-36"
            value={filters.tag}
            onChange={(e) => set('tag', e.target.value)}
            options={[['', 'Mọi thẻ'], ...facets!.tags.map((tag) => [tag, tag] as [string, string])]}
          />
        )}
        <Select aria-label="Sắp xếp" className="w-44" value={`${sort}:${order}`} onChange={(e) => set('sort', e.target.value)} options={SORTS} />
        <div className="ml-auto flex rounded-md border">
          <IconButton label="Dạng lưới" icon={Grid2x2} aria-pressed={view === 'grid'} className={cn(view === 'grid' && 'bg-raised text-ink')} onClick={() => switchView('grid')} />
          <IconButton label="Dạng danh sách" icon={List} aria-pressed={view === 'list'} className={cn(view === 'list' && 'bg-raised text-ink')} onClick={() => switchView('list')} />
        </div>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-accent/40 bg-panel px-4 py-2 shadow-lg">
          <span className="mr-auto">Đã chọn {selected.size} video</span>
          <Button size="sm" icon={SlidersHorizontal} onClick={() => setBulk('process')}>Xử lý hàng loạt</Button>
          <Button size="sm" icon={FolderInput} onClick={() => setBulk('organize')}>Thư mục và thẻ</Button>
          <Button size="sm" variant="danger" icon={Trash2} loading={remove.isPending} onClick={() => void askRemove([...selected])}>Xóa</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Bỏ chọn</Button>
        </div>
      )}

      {query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/5]" />)}
        </div>
      ) : !videos.length ? (
        <Panel>
          <EmptyState
            icon={VideoIcon}
            title={filtered ? 'Không có video nào khớp bộ lọc' : 'Thư viện đang trống'}
            action={
              filtered ? (
                <Button onClick={() => (setSearch(''), setParams({}))}>Xóa bộ lọc</Button>
              ) : (
                <Button variant="primary" icon={Upload} onClick={() => set('import', '1')}>Nhập video đầu tiên</Button>
              )
            }
          >
            {!filtered && 'Nhập video quay từ điện thoại, dựng bằng CapCut hoặc tạo bằng công cụ AI.'}
          </EmptyState>
        </Panel>
      ) : view === 'grid' ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {videos.map((video) => (
            <li key={video.id} className={cn('group relative overflow-hidden rounded-lg border bg-panel transition-colors hover:border-muted/60', selected.has(video.id) && 'border-accent')}>
              <Link to={`/studio/${video.id}`} className="block" aria-label={`Mở ${video.name}`}>
                <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} className="aspect-[4/5] w-full rounded-none" />
                <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-xs tabular-nums text-white">{formatDuration(video.duration)}</span>
              </Link>
              <div className={cn('absolute left-2 top-2 rounded bg-black/60 p-1.5 pb-1 transition-opacity', !selected.has(video.id) && 'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}>
                <Checkbox label={`Chọn ${video.name}`} hideLabel checked={selected.has(video.id)} onChange={() => toggle(video.id)} />
              </div>
              <div className="flex items-start gap-1 py-2 pl-3 pr-1">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate font-medium" title={video.name}>{video.name}</p>
                  <StatusBadge status={video.status} />
                </div>
                {menu(video)}
              </div>
            </li>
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
                <Th right>Thời lượng</Th>
                <Th right>Dung lượng</Th>
                <Th>Ngày nhập</Th>
                <Th />
              </>
            }
          >
            {videos.map((video) => (
              <tr key={video.id} className="hover:bg-raised/50">
                <Td><Checkbox label={`Chọn ${video.name}`} hideLabel checked={selected.has(video.id)} onChange={() => toggle(video.id)} /></Td>
                <Td>
                  <Link to={`/studio/${video.id}`} className="flex items-center gap-3 hover:underline">
                    <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} className="h-10 w-10" />
                    <span className="max-w-xs truncate">{video.name}</span>
                  </Link>
                </Td>
                <Td><StatusBadge status={video.status} /></Td>
                <Td className="whitespace-nowrap text-muted">{video.width}×{video.height} ({video.aspect_ratio})</Td>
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

      <ImportDialog open={params.has('import')} onClose={() => set('import', '')} />
      {editing && <EditDialog key={editing.id} video={editing} folders={facets?.folders.map((f) => f.name) ?? []} onClose={() => setEditing(null)} />}
      {bulk === 'organize' && <OrganizeDialog ids={[...selected]} onClose={() => (setBulk(null), setSelected(new Set()))} />}
      {bulk === 'process' && <BulkProcessDialog ids={[...selected]} onClose={() => (setBulk(null), setSelected(new Set()))} />}
    </>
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
