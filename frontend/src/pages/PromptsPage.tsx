/** Prompt management: browse, preview with real data, edit, versions, builder. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Copy, Download, FileUp, LayoutGrid, MoreHorizontal, Pencil, Pin, Plus, Rows3, Star, TextQuote, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Highlighted, PromptEditor } from '@/components/PromptEditor'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Notice, PageHeader, Panel, RowsSkeleton, Skeleton, Tabs } from '@/components/ui/display'
import { Checkbox, Chip, Field, Input, SearchInput, Segmented, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, Drawer, useConfirm } from '@/components/ui/overlay'
import { useAccounts, useAction, useDebounced, useStored, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { cn, copyText, downloadJson, fold } from '@/lib/utils'
import type { Paged, Product, Prompt, PromptMeta, PromptVersion, Rendered, Video } from '@/types'

interface Draft {
  id?: number
  name: string
  category: string
  description: string
  body: string
  required_variables: string[]
}
const REFRESH = ['prompts', 'render']
const BLANK: Draft = { name: '', category: 'caption', description: '', body: '', required_variables: [] }
const usePromptMeta = () => useQuery({ queryKey: ['prompt-meta'], queryFn: () => api.get<PromptMeta>('/prompts/meta'), staleTime: Infinity }).data
const usePickerVideos = () => useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []

const copyTemplate = (prompt: Prompt) =>
  void copyText(prompt.body, 'Đã sao chép mẫu.', prompt.variables.length ? 'Mẫu còn chứa biến. Mở mẫu và chọn video để sao chép bản đã điền.' : undefined)

export default function PromptsPage() {
  const meta = usePromptMeta()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useStored<'grid' | 'list'>('prompts-view', 'grid')
  const [mode, setMode] = useState<'library' | 'builder'>('library')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pinning, setPinning] = useState<Prompt | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [favorite, setFavorite] = useState(false)
  const confirm = useConfirm()
  const file = useRef<HTMLInputElement>(null)
  const { data, error, refetch } = useQuery({ queryKey: ['prompts'], queryFn: () => api.get<Prompt[]>('/prompts') })
  const star = useAction((p: Prompt) => api.patch(`/prompts/${p.id}`, { is_favorite: !p.is_favorite }), { refresh: REFRESH })
  const duplicate = useAction((id: number) => api.post(`/prompts/${id}/duplicate`), { success: 'Đã nhân bản.', refresh: REFRESH })
  const remove = useAction((id: number) => api.delete(`/prompts/${id}`), { success: 'Đã xóa prompt.', refresh: REFRESH, onDone: () => open(null) })
  const exportAll = useAction(() => api.get('/prompts/export'), { onDone: (bundle) => downloadJson('contentflow-prompts.json', bundle) })
  const importFile = useAction(
    async (chosen: File) => {
      let bundle: unknown
      try {
        bundle = JSON.parse(await chosen.text())
      } catch {
        throw new Error('Tệp không phải JSON hợp lệ.')
      }
      return api.post<{ created: number; skipped: number }>('/prompts/import', bundle)
    },
    { success: (r) => `Đã thêm ${r.created} prompt, bỏ qua ${r.skipped} prompt đã có.`, refresh: REFRESH },
  )
  const open = (id: number | null) => setParams((p) => (id ? p.set('prompt', String(id)) : p.delete('prompt'), p), { replace: true })
  const viewing = data?.find((p) => p.id === Number(params.get('prompt')))
  const term = fold(search.trim())
  const matching = data?.filter((p) => (!favorite || p.is_favorite) && (!term || fold(`${p.name} ${p.description} ${p.body}`).includes(term)))
  const shown = matching?.filter((p) => !category || p.category === category)
  const categories = Object.entries(meta?.categories ?? {}).filter(([id]) => data?.some((p) => p.category === id))
  const menu = (prompt: Prompt) => (
    <ActionMenu
      trigger={<IconButton label={`Thao tác với ${prompt.name}`} icon={MoreHorizontal} />}
      items={[
        { label: 'Sửa', icon: Pencil, onSelect: () => setDraft(prompt) },
        { label: 'Nhân bản', icon: Copy, onSelect: () => duplicate.mutate(prompt.id) },
        { label: 'Gắn với Page hoặc video', icon: Pin, onSelect: () => setPinning(prompt) },
        { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa prompt này?', body: `“${prompt.name}” và mọi phiên bản của nó.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(prompt.id)) },
      ]}
    />
  )
  const starButton = (prompt: Prompt) => (
    <IconButton label={prompt.is_favorite ? 'Bỏ yêu thích' : 'Yêu thích'} icon={Star} aria-pressed={prompt.is_favorite} className={cn(prompt.is_favorite && 'text-warn hover:text-warn [&_svg]:fill-current')} onClick={() => star.mutate(prompt)} />
  )
  return (
    <>
      <PageHeader
        title="Prompt Library"
        note="Tự điền mẫu từ dữ liệu video, Page và sản phẩm."
        actions={
          <>
            <Button variant="ghost" className="max-sm:[&_svg]:hidden" icon={FileUp} loading={importFile.isPending} onClick={() => file.current?.click()}>Nhập</Button>
            <Button variant="ghost" className="max-sm:[&_svg]:hidden" loading={exportAll.isPending} icon={Download} onClick={() => exportAll.mutate(undefined)}>Xuất tất cả</Button>
            <Button variant="primary" icon={Plus} onClick={() => setDraft(BLANK)}>Tạo prompt</Button>
          </>
        }
      />
      <input ref={file} type="file" hidden accept=".json" onChange={(e) => (e.target.files?.[0] && importFile.mutate(e.target.files[0]), (e.target.value = ''))} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented label="Chế độ" value={mode} onChange={setMode} options={[{ value: 'library', label: 'Thư viện' }, { value: 'builder', label: 'Prompt Builder' }]} />
        {mode === 'library' && (
          <>
            <SearchInput label="Tìm prompt" className="order-last w-full sm:order-none sm:flex-1 sm:max-w-sm" value={search} onChange={setSearch} />
            <Segmented className="ml-auto" label="Kiểu hiển thị" value={view} onChange={setView} options={[{ value: 'grid', label: 'Dạng thẻ', icon: LayoutGrid, iconOnly: true }, { value: 'list', label: 'Dạng danh sách', icon: Rows3, iconOnly: true }]} />
          </>
        )}
      </div>
      {mode === 'library' && (
        <div className="mb-5 flex items-center gap-2" role="group" aria-label="Lọc prompt">
          <Select
            aria-label="Danh mục prompt"
            className="max-w-64 flex-1"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            options={[
              ['', matching ? `Tất cả danh mục (${matching.length})` : 'Tất cả danh mục'],
              ...categories.map(([id, label]): [string, string] => [id, `${label} (${matching?.filter(p => p.category === id).length ?? 0})`]),
            ]}
          />
          <Chip on={favorite} icon={Star} onClick={() => setFavorite(!favorite)}>Yêu thích</Chip>
        </div>
      )}
      <div className={cn(mode !== 'builder' && 'hidden')}>
        <Panel><Builder meta={meta} onSave={(body) => setDraft({ ...BLANK, body })} /></Panel>
      </div>
      {mode === 'library' &&
        (error ? <ErrorState error={error} onRetry={() => void refetch()} /> : !shown ? (
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52 rounded-xl" />)}</div>
        ) : !shown.length ? (
          <Panel><EmptyState icon={TextQuote} title="Không có prompt nào khớp" action={<Button onClick={() => (setSearch(''), setCategory(''), setFavorite(false))}>Bỏ bộ lọc</Button>} /></Panel>
        ) : view === 'grid' ? (
          <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]">
            {shown.map((prompt) => (
              <li key={prompt.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-panel shadow-card transition-colors hover:border-line-strong">
                <div className="flex items-start gap-1 pl-4 pr-2 pt-3.5">
                  <div className="min-w-0 flex-1">
                    <button type="button" className="line-clamp-2 text-left text-base font-semibold leading-snug hover:text-accent-soft" onClick={() => open(prompt.id)}>{prompt.name}</button>
                    <p className="mt-1 text-support text-muted">{meta?.categories[prompt.category] ?? prompt.category}</p>
                  </div>
                  {starButton(prompt)}
                </div>
                <button type="button" tabIndex={-1} aria-hidden onClick={() => open(prompt.id)} className="mx-4 mt-3 block flex-1 text-left">
                  <span className="line-clamp-4 whitespace-pre-wrap text-support leading-relaxed text-muted [overflow-wrap:anywhere]"><Highlighted solid known={meta && Object.keys(meta.variables)} value={prompt.body.replace(/\n{2,}/g, '\n').slice(0, 400)} /></span>
                </button>
                <div className="mt-3 flex items-center gap-1 border-t py-1.5 pl-4 pr-2 text-xs text-muted">
                  <span className="min-w-0 flex-1 truncate">{prompt.variables.length} biến, bản {prompt.current_version}{prompt.account_id && ', gắn Page'}{prompt.video_id && ', gắn video'}</span>
                  <IconButton label="Sao chép mẫu" icon={Copy} onClick={() => copyTemplate(prompt)} />
                  {menu(prompt)}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Panel flush>
            <ul className="divide-y">
              {shown.map((prompt) => (
                <li key={prompt.id} className="flex items-center gap-2 px-3 py-2.5">
                  {starButton(prompt)}
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => open(prompt.id)}>
                    <span className="block truncate font-medium hover:text-accent-soft">{prompt.name}</span>
                    <span className="block truncate text-support text-muted">{prompt.description || prompt.body}</span>
                  </button>
                  <Badge className="hidden md:inline-flex">{meta?.categories[prompt.category] ?? prompt.category}</Badge>
                  <IconButton label="Sao chép mẫu" icon={Copy} onClick={() => copyTemplate(prompt)} />
                  {menu(prompt)}
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      {viewing && meta && <PromptDrawer key={viewing.id} prompt={viewing} meta={meta} onClose={() => open(null)} onEdit={() => setDraft(viewing)} />}
      {draft && meta && <PromptDialog draft={draft} meta={meta} onClose={() => setDraft(null)} />}
      {pinning && <PinDialog prompt={pinning} onClose={() => setPinning(null)} />}
    </>
  )
}

function PromptDrawer({ prompt, meta, onClose, onEdit }: { prompt: Prompt; meta: PromptMeta; onClose: () => void; onEdit: () => void }) {
  const [tab, setTab] = useState('body')
  const [videoId, setVideoId] = useState('')
  const videos = usePickerVideos()
  const known = Object.keys(meta.variables)
  const rendered = useQuery({
    queryKey: ['render', 'drawer', prompt.id, prompt.current_version, videoId],
    queryFn: () => api.post<Rendered>('/prompts/render', { template_id: prompt.id, video_id: Number(videoId) || null }),
    enabled: tab === 'result',
    placeholderData: (p) => p,
  }).data
  const missing = rendered?.missing_required ?? []
  return (
    <Drawer
      open
      onClose={onClose}
      title={prompt.name}
      description={prompt.description || meta.categories[prompt.category]}
      footer={
        <>
          {tab === 'result' ? (
            <Button variant="primary" icon={Copy} disabled={!rendered || missing.length > 0} onClick={() => void copyText(rendered!.text, 'Đã sao chép prompt đã điền.')}>Sao chép prompt đã điền</Button>
          ) : (
            <Button variant="primary" icon={Copy} onClick={() => copyTemplate(prompt)}>Sao chép mẫu</Button>
          )}
          <Button icon={Pencil} onClick={onEdit}>Sửa mẫu</Button>
        </>
      }
    >
      <div className="-mx-5 -mt-5 sm:-mx-6">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            {
              id: 'body',
              label: 'Mẫu',
              content: (
                <div className="space-y-5 px-5 py-5 sm:px-6">
                  <pre className="whitespace-pre-wrap rounded-lg border bg-canvas p-4 text-support leading-relaxed [overflow-wrap:anywhere]"><Highlighted solid known={known} value={prompt.body} /></pre>
                  {prompt.variables.length > 0 && (
                    <section>
                      <h3 className="mb-2 font-semibold">Biến trong mẫu</h3>
                      <ul className="divide-y rounded-lg border">
                        {prompt.variables.map((name) => (
                          <li key={name} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                            <span>{meta.variables[name] ?? 'Biến không tồn tại'} <code className="ml-1 font-mono text-xs text-muted">{name}</code></span>
                            {prompt.required_variables.includes(name) ? <Badge tone="accent">Bắt buộc</Badge> : <span className="text-xs text-muted">Có thể trống</span>}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              ),
            },
            {
              id: 'result',
              label: 'Kết quả sau khi điền',
              content: (
                <div className="space-y-4 px-5 py-5 sm:px-6">
                  <Field label="Điền dữ liệu từ video"><Select value={videoId} onChange={(e) => setVideoId(e.target.value)} options={[['', 'Không chọn'], ...videos.map((v) => [v.id, v.name] as [number, string])]} /></Field>
                  <Missing rendered={rendered} meta={meta} />
                  {rendered ? <pre className="whitespace-pre-wrap rounded-lg border bg-canvas p-4 text-support leading-relaxed [overflow-wrap:anywhere]"><Highlighted solid known={[]} value={rendered.text} /></pre> : <Skeleton className="h-60" />}
                </div>
              ),
            },
            { id: 'versions', label: 'Phiên bản', content: <Versions prompt={prompt} known={known} /> },
          ]}
        />
      </div>
    </Drawer>
  )
}

function Missing({ rendered, meta }: { rendered?: Rendered; meta: PromptMeta }) {
  if (!rendered) return null
  const names = (list: string[]) => list.map((v) => meta.variables[v] ?? v).join(', ')
  return (
    <>
      {rendered.unknown.length > 0 && <Notice tone="bad" title="Biến không tồn tại">{rendered.unknown.join(', ')}</Notice>}
      {rendered.missing_required.length > 0 && <Notice tone="warn" title="Thiếu biến bắt buộc">{names(rendered.missing_required)}</Notice>}
      {rendered.missing_optional.length > 0 && <Notice title="Biến còn trống">{names(rendered.missing_optional)}. Trong prompt sẽ ghi “chưa cung cấp”.</Notice>}
    </>
  )
}

function VariableButtons({ meta, onInsert }: { meta?: PromptMeta; onInsert: (name: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(meta?.variables ?? {}).map(([name, label]) => (
        <button key={name} type="button" title={`{{${name}}}`} onClick={() => onInsert(name)} className="rounded-md border bg-canvas px-2 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink">{label}</button>
      ))}
    </div>
  )
}

function PromptDialog({ draft, meta, onClose }: { draft: Draft; meta: PromptMeta; onClose: () => void }) {
  const [form, setForm] = useState<Draft>(draft)
  const [note, setNote] = useState('')
  const [videoId, setVideoId] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const videos = usePickerVideos()
  const used = [...new Set([...form.body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]))]
  const body = useDebounced(form.body)
  const preview = useQuery({
    queryKey: ['render', 'editor', body, videoId, form.required_variables],
    queryFn: () => api.post<Rendered>('/prompts/render', { body, video_id: Number(videoId) || null }),
    enabled: Boolean(body.trim()),
    placeholderData: (p) => p,
  }).data
  const required = form.required_variables.filter((v) => used.includes(v))
  const save = useAction(
    () => {
      const data = { name: form.name, category: form.category, description: form.description, body: form.body, required_variables: required }
      return draft.id ? api.patch(`/prompts/${draft.id}`, { ...data, note }) : api.post('/prompts', data)
    },
    { success: 'Đã lưu prompt.', refresh: REFRESH, onDone: onClose },
  )
  const insert = (name: string) => {
    const at = area.current?.selectionStart ?? form.body.length
    setForm({ ...form, body: `${form.body.slice(0, at)}{{${name}}}${form.body.slice(at)}` })
    area.current?.focus()
  }
  return (
    <Dialog open onClose={onClose} size="xl" title={draft.id ? 'Sửa prompt' : 'Tạo prompt'} footer={<Button variant="primary" loading={save.isPending} disabled={!form.name.trim() || !form.body.trim() || Boolean(preview?.unknown.length)} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tên"><Input value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Danh mục"><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={Object.entries(meta.categories)} /></Field>
          </div>
          <Field label="Mô tả"><Input value={form.description} maxLength={500} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Nội dung"><PromptEditor ref={area} rows={16} known={Object.keys(meta.variables)} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          <div>
            <p className="mb-2 text-support font-medium text-muted">Chèn biến tại con trỏ</p>
            <VariableButtons meta={meta} onInsert={insert} />
          </div>
          {draft.id && <Field label="Ghi chú cho phiên bản này"><Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>}
        </div>
        <div className="space-y-4">
          {used.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-support font-medium text-muted">Biến bắt buộc phải có giá trị</legend>
              {used.filter((v) => meta.variables[v]).map((v) => <Checkbox key={v} label={meta.variables[v]} checked={required.includes(v)} onChange={(on) => setForm({ ...form, required_variables: on ? [...required, v] : required.filter((x) => x !== v) })} />)}
            </fieldset>
          )}
          <Field label="Xem thử với video"><Select value={videoId} onChange={(e) => setVideoId(e.target.value)} options={[['', 'Không chọn'], ...videos.map((v) => [v.id, v.name] as [number, string])]} /></Field>
          {form.body.trim() && <Missing rendered={preview} meta={meta} />}
          <div>
            <p className="mb-1.5 text-support font-medium text-muted">Xem trước</p>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border bg-canvas p-4 text-support leading-relaxed [overflow-wrap:anywhere]">{form.body.trim() ? preview?.text : 'Nhập nội dung để xem trước.'}</pre>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function Versions({ prompt, known }: { prompt: Prompt; known: string[] }) {
  const { at } = useZone()
  const data = useQuery({ queryKey: ['prompts', 'versions', prompt.id, prompt.current_version], queryFn: () => api.get<PromptVersion[]>(`/prompts/${prompt.id}/versions`) }).data
  const restore = useAction((version: number) => api.post(`/prompts/${prompt.id}/versions/${version}/restore`), { success: 'Đã chuyển sang phiên bản này. Các phiên bản khác vẫn được giữ.', refresh: REFRESH })
  if (!data) return <RowsSkeleton rows={3} />
  return (
    <ol className="divide-y">
      {data.map((v) => (
        <li key={v.version} className="px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">Phiên bản {v.version}</span>
            {v.version === prompt.current_version ? <Badge tone="good">Đang dùng</Badge> : <Button size="sm" className="ml-auto" loading={restore.isPending && restore.variables === v.version} onClick={() => restore.mutate(v.version)}>Dùng bản này</Button>}
          </div>
          <p className="mt-0.5 text-support text-muted">{at(v.created_at)}{v.note && `, ${v.note}`}</p>
          <details className="mt-2">
            <summary className="cursor-pointer text-support text-muted">Xem nội dung</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg border bg-canvas p-4 text-support leading-relaxed [overflow-wrap:anywhere]"><Highlighted solid known={known} value={v.body} /></pre>
          </details>
        </li>
      ))}
    </ol>
  )
}

function PinDialog({ prompt, onClose }: { prompt: Prompt; onClose: () => void }) {
  const accounts = useAccounts().data?.items ?? []
  const videos = usePickerVideos()
  const [account, setAccount] = useState(prompt.account_id ?? '')
  const [video, setVideo] = useState(prompt.video_id ?? '')
  const save = useAction(() => api.patch(`/prompts/${prompt.id}`, { account_id: Number(account) || null, video_id: Number(video) || null }), { success: 'Đã lưu.', refresh: REFRESH, onDone: onClose })
  return (
    <Dialog open onClose={onClose} size="sm" title="Gắn prompt" description="Prompt gắn với video được chọn sẵn khi mở video đó." footer={<Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="space-y-4">
        <Field label="Page"><Select value={account} onChange={(e) => setAccount(e.target.value)} options={[['', 'Không gắn'], ...accounts.map((a) => [a.id, a.name] as [number, string])]} /></Field>
        <Field label="Video"><Select value={video} onChange={(e) => setVideo(e.target.value)} options={[['', 'Không gắn'], ...videos.map((v) => [v.id, v.name] as [number, string])]} /></Field>
      </div>
    </Dialog>
  )
}

const PARTS: [key: string, label: string, hint: string][] = [
  ['role', 'Vai trò', 'Bạn là người viết nội dung cho video ngắn về nấu ăn'],
  ['task', 'Nhiệm vụ', 'Viết caption cho video {{video_title}}'],
  ['context', 'Bối cảnh', 'Có thể chèn biến, ví dụ {{transcript}}'],
  ['audience', 'Đối tượng', 'Người mới học nấu ăn'],
  ['tone', 'Giọng điệu', 'Gần gũi, không phóng đại'],
  ['language', 'Ngôn ngữ', 'Tiếng Việt'],
  ['constraints', 'Ràng buộc', 'Không bịa thông tin, không hứa kết quả'],
  ['length', 'Độ dài', 'Dưới 150 chữ'],
  ['output', 'Cấu trúc đầu ra', 'JSON gồm title, caption, hashtags'],
  ['extra', 'Yêu cầu thêm', ''],
]
const LONG = ['task', 'context', 'constraints', 'output', 'extra']

function Builder({ meta, onSave }: { meta?: PromptMeta; onSave: (body: string) => void }) {
  const [parts, setParts] = useState<Record<string, string>>({ language: 'Tiếng Việt' })
  const [focus, setFocus] = useState('context')
  const [product, setProduct] = useState('')
  const [video, setVideo] = useState('')
  const [text, setText] = useState('')
  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { active: true, page_size: 200 }) }).data?.items ?? []
  const videos = usePickerVideos()
  const template = PARTS.filter(([key]) => parts[key]?.trim()).map(([key, label]) => `## ${label}\n${parts[key].trim()}`).join('\n\n')
  const generate = useAction(() => api.post<Rendered>('/prompts/render', { body: template, video_id: Number(video) || null, product_ids: product ? [Number(product)] : [] }), {
    onDone: (r) => {
      setText(r.text)
      const missing = [...r.missing_required, ...r.missing_optional]
      if (r.unknown.length) toast.error(`Biến không tồn tại: ${r.unknown.join(', ')}`)
      else if (missing.length) toast.warning('Có biến chưa có dữ liệu', { description: missing.map((v) => meta?.variables[v] ?? v).join(', ') })
    },
  })
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {PARTS.map(([key, label, hint]) => (
            <Field key={key} label={label} className={LONG.includes(key) ? 'sm:col-span-2' : ''}>
              {LONG.includes(key) ? (
                <Textarea rows={2} placeholder={hint} value={parts[key] ?? ''} onFocus={() => setFocus(key)} onChange={(e) => setParts({ ...parts, [key]: e.target.value })} />
              ) : (
                <Input placeholder={hint} value={parts[key] ?? ''} onFocus={() => setFocus(key)} onChange={(e) => setParts({ ...parts, [key]: e.target.value })} />
              )}
            </Field>
          ))}
        </div>
        <div>
          <p className="mb-2 text-support text-muted">Chèn biến vào ô {PARTS.find(([k]) => k === focus)![1]}</p>
          <VariableButtons meta={meta} onInsert={(name) => setParts({ ...parts, [focus]: `${parts[focus] ?? ''}{{${name}}}` })} />
        </div>
      </div>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lấy dữ liệu từ video"><Select value={video} onChange={(e) => setVideo(e.target.value)} options={[['', 'Không chọn'], ...videos.map((v) => [v.id, v.name] as [number, string])]} /></Field>
          <Field label="Lấy dữ liệu từ sản phẩm"><Select value={product} onChange={(e) => setProduct(e.target.value)} options={[['', 'Không chọn'], ...products.map((p) => [p.id, p.name] as [number, string])]} /></Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!template} loading={generate.isPending} onClick={() => generate.mutate(undefined)}>Dựng prompt</Button>
          <Button icon={Copy} disabled={!text} onClick={() => void copyText(text, 'Đã sao chép prompt.')}>Sao chép prompt</Button>
          <Button disabled={!template} onClick={() => onSave(template)}>Lưu vào thư viện</Button>
        </div>
        <Field label="Prompt hoàn chỉnh"><PromptEditor rows={22} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </div>
    </div>
  )
}
