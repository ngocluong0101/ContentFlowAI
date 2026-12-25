/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Copy, Download, FileUp, History, MoreVertical, Pencil, Pin, Plus, Star, TextQuote, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Panel, RowsSkeleton, Tabs } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { useAccounts, useAction, useDebounced, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { cn, copyText, downloadJson } from '@/lib/utils'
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
const usePromptMeta = () => useQuery({ queryKey: ['prompt-meta'], queryFn: () => api.get<PromptMeta>('/prompts/meta'), staleTime: Infinity }).data

export default function PromptsPage() {
  const meta = usePromptMeta()
  const [tab, setTab] = useState('library')
  const [draft, setDraft] = useState<Draft | null>(null)
  return (
    <>
      <PageHeader title="Prompt Library" note="Mẫu prompt dùng lại được cho AI bên ngoài và AI trên máy." />
      <Panel flush>
        <Tabs
          value={tab}
          onChange={setTab}
          keepMounted
          tabs={[
            { id: 'library', label: 'Thư viện', content: <PromptList meta={meta} onEdit={setDraft} /> },
            { id: 'builder', label: 'Prompt Builder', content: <Builder meta={meta} onSave={(body) => setDraft({ name: '', category: 'caption', description: '', body, required_variables: [] })} /> },
          ]}
        />
      </Panel>
      {draft && meta && <PromptDialog draft={draft} meta={meta} onClose={() => setDraft(null)} />}
    </>
  )
}

function PromptList({ meta, onEdit }: { meta?: PromptMeta; onEdit: (draft: Draft) => void }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [favorite, setFavorite] = useState(false)
  const [history, setHistory] = useState<Prompt | null>(null)
  const [pinning, setPinning] = useState<Prompt | null>(null)
  const term = useDebounced(search)
  const confirm = useConfirm()
  const file = useRef<HTMLInputElement>(null)
  const { data, error, refetch } = useQuery({ queryKey: ['prompts', term, category, favorite], queryFn: () => api.get<Prompt[]>('/prompts', { search: term, category, favorite }) })
  const star = useAction((p: Prompt) => api.patch(`/prompts/${p.id}`, { is_favorite: !p.is_favorite }), { refresh: REFRESH })
  const duplicate = useAction((id: number) => api.post(`/prompts/${id}/duplicate`), { success: 'Đã nhân bản.', refresh: REFRESH })
  const remove = useAction((id: number) => api.delete(`/prompts/${id}`), { success: 'Đã xóa prompt.', refresh: REFRESH })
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
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <SearchInput label="Tìm prompt" className="w-60" value={search} onChange={setSearch} />
        <Select aria-label="Danh mục" className="w-48" value={category} onChange={(e) => setCategory(e.target.value)} options={[['', 'Mọi danh mục'], ...Object.entries(meta?.categories ?? {})]} />
        <Button icon={Star} aria-pressed={favorite} className={cn(favorite && 'border-accent text-accent-soft')} onClick={() => setFavorite(!favorite)}>Yêu thích</Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button icon={FileUp} loading={importFile.isPending} onClick={() => file.current?.click()}>Nhập</Button>
          <Button icon={Download} onClick={() => exportAll.mutate(undefined)}>Xuất tất cả</Button>
          <Button variant="primary" icon={Plus} onClick={() => onEdit({ name: '', category: 'caption', description: '', body: '', required_variables: [] })}>Tạo prompt</Button>
        </div>
        <input ref={file} type="file" hidden accept=".json" onChange={(e) => (e.target.files?.[0] && importFile.mutate(e.target.files[0]), (e.target.value = ''))} />
      </div>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? <RowsSkeleton /> : data.length ? (
        <ul className="divide-y">
          {data.map((prompt) => (
            <li key={prompt.id} className="flex items-start gap-3 px-4 py-3.5">
              <IconButton label={prompt.is_favorite ? 'Bỏ yêu thích' : 'Yêu thích'} icon={Star} aria-pressed={prompt.is_favorite} className={cn('-ml-1', prompt.is_favorite && 'text-warn [&_svg]:fill-current')} onClick={() => star.mutate(prompt)} />
              <div className="min-w-0 flex-1">
                <button type="button" className="text-left font-medium hover:underline" onClick={() => onEdit(prompt)}>{prompt.name}</button>
                <p className="text-xs text-muted">{meta?.categories[prompt.category] ?? prompt.category}, phiên bản {prompt.current_version}{prompt.is_builtin && ', mẫu có sẵn'}{prompt.account_id && ', gắn với Page'}{prompt.video_id && ', gắn với video'}</p>
                <p className="mt-1 line-clamp-2 text-muted">{prompt.description || prompt.body}</p>
              </div>
              <IconButton label="Sao chép mẫu" icon={Copy} onClick={() => void copyText(prompt.body).then(() => toast.success('Đã sao chép mẫu.', { description: prompt.variables.length ? 'Mẫu còn chứa biến. Dùng trong AI Assistant để điền tự động.' : undefined }))} />
              <ActionMenu
                trigger={<IconButton label={`Thao tác với ${prompt.name}`} icon={MoreVertical} />}
                items={[
                  { label: 'Sửa', icon: Pencil, onSelect: () => onEdit(prompt) },
                  { label: 'Nhân bản', icon: Copy, onSelect: () => duplicate.mutate(prompt.id) },
                  { label: 'Gắn với Page hoặc video', icon: Pin, onSelect: () => setPinning(prompt) },
                  { label: 'Các phiên bản', icon: History, onSelect: () => setHistory(prompt) },
                  { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa prompt này?', body: `“${prompt.name}” và mọi phiên bản của nó.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(prompt.id)) },
                ]}
              />
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={TextQuote} title="Không có prompt nào khớp" />}
      {history && <VersionsDialog prompt={history} onClose={() => setHistory(null)} />}
      {pinning && <PinDialog prompt={pinning} onClose={() => setPinning(null)} />}
    </>
  )
}

function VariableButtons({ meta, onInsert }: { meta?: PromptMeta; onInsert: (name: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(meta?.variables ?? {}).map(([name, label]) => (
        <button key={name} type="button" title={label} onClick={() => onInsert(name)} className="rounded border bg-canvas px-2 py-1 text-xs text-muted hover:border-accent hover:text-ink">{`{{${name}}}`}</button>
      ))}
    </div>
  )
}

function PromptDialog({ draft, meta, onClose }: { draft: Draft; meta: PromptMeta; onClose: () => void }) {
  const [form, setForm] = useState<Draft>(draft)
  const [note, setNote] = useState('')
  const [videoId, setVideoId] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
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
          <Field label="Nội dung"><Textarea ref={area} rows={14} className="font-mono text-xs leading-relaxed" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          <VariableButtons meta={meta} onInsert={insert} />
          {draft.id && <Field label="Ghi chú cho phiên bản này"><Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>}
        </div>
        <div className="space-y-4">
          {used.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-xs font-medium text-muted">Biến bắt buộc phải có giá trị</legend>
              {used.filter((v) => meta.variables[v]).map((v) => <Checkbox key={v} label={meta.variables[v]} checked={required.includes(v)} onChange={(on) => setForm({ ...form, required_variables: on ? [...required, v] : required.filter((x) => x !== v) })} />)}
            </fieldset>
          )}
          {Boolean(preview?.unknown.length) && <Notice tone="bad" title="Biến không tồn tại">{preview!.unknown.join(', ')}</Notice>}
          <Field label="Xem thử với video"><Select value={videoId} onChange={(e) => setVideoId(e.target.value)} options={[['', 'Không chọn'], ...videos.map((v) => [v.id, v.name] as [number, string])]} /></Field>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">Xem trước</p>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md border bg-canvas p-3 text-xs leading-relaxed [overflow-wrap:anywhere]">{form.body.trim() ? preview?.text : 'Nhập nội dung để xem trước.'}</pre>
            {preview && [...preview.missing_required, ...preview.missing_optional].length > 0 && <p className="mt-2 text-xs text-warn">Chưa có dữ liệu: {[...preview.missing_required, ...preview.missing_optional].map((v) => meta.variables[v] ?? v).join(', ')}</p>}
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function VersionsDialog({ prompt, onClose }: { prompt: Prompt; onClose: () => void }) {
  const { at } = useZone()
  const data = useQuery({ queryKey: ['prompts', 'versions', prompt.id], queryFn: () => api.get<PromptVersion[]>(`/prompts/${prompt.id}/versions`) }).data
  const restore = useAction((version: number) => api.post(`/prompts/${prompt.id}/versions/${version}/restore`), { success: 'Đã khôi phục thành phiên bản mới.', refresh: REFRESH, onDone: onClose })
  const newest = Math.max(...(data ?? []).map((v) => v.version), 0)
  return (
    <Dialog open onClose={onClose} title="Các phiên bản" description={prompt.name}>
      {!data ? <RowsSkeleton rows={3} /> : (
        <ul className="divide-y">
          {data.map((v) => (
            <li key={v.version} className="py-3">
              <div className="flex items-center justify-between gap-3"><span><b className="font-medium">Phiên bản {v.version}</b> <span className="text-xs text-muted">{at(v.created_at)}{v.note && `, ${v.note}`}</span></span>{v.version !== newest && <Button size="sm" loading={restore.isPending} onClick={() => restore.mutate(v.version)}>Khôi phục</Button>}</div>
              <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer">Xem nội dung</summary><pre className="mt-2 whitespace-pre-wrap rounded bg-canvas p-3 [overflow-wrap:anywhere]">{v.body}</pre></details>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

function PinDialog({ prompt, onClose }: { prompt: Prompt; onClose: () => void }) {
  const accounts = useAccounts().data?.items ?? []
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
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
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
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
    <div className="grid gap-6 p-4 lg:grid-cols-2">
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
          <p className="mb-2 text-xs text-muted">Chèn biến vào ô {PARTS.find(([k]) => k === focus)![1]}</p>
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
          <Button icon={Copy} disabled={!text} onClick={() => void copyText(text).then(() => toast.success('Đã sao chép prompt.'))}>Sao chép prompt</Button>
          <Button disabled={!template} onClick={() => onSave(template)}>Lưu vào thư viện</Button>
        </div>
        <Field label="Prompt hoàn chỉnh"><Textarea rows={20} className="font-mono text-xs leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </div>
    </div>
  )
}
