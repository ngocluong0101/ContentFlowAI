/** Notes on other people's Pages and videos. The app stores the address and never visits it. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { BookmarkPlus, ExternalLink, Lightbulb, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Panel, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, SearchInput, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { IdeaDialog } from '@/features/research/IdeaDialog'
import { BLANK_IDEA, SOURCES, useNiches } from '@/features/research/shared'
import { useAction, useDebounced } from '@/hooks/data'
import { api } from '@/lib/api'
import { splitList } from '@/lib/utils'
import type { IdeaFields, Reference } from '@/types/centers'

const KINDS: Record<Reference['kind'], string> = { page: 'Facebook Page', channel: 'Kênh YouTube', video: 'Video', other: 'Khác' }
type Draft = Omit<Reference, 'id' | 'created_at'> & { id?: number }
const BLANK: Draft = { niche_id: null, kind: 'video', name: '', url: '', hook: '', format: '', topic: '', cta: '', lesson: '', notes: '', tags: [], source: 'manual' }

export function References() {
  const confirm = useConfirm()
  const niches = useNiches().data ?? []
  const [filter, setFilter] = useState({ niche_id: '', kind: '', tag: '' })
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [idea, setIdea] = useState<IdeaFields | null>(null)
  const request = { ...filter, search: useDebounced(search) }
  const query = useQuery({ queryKey: ['references', request], queryFn: () => api.get<Reference[]>('/references', request), placeholderData: keepPreviousData })
  const remove = useAction((id: number) => api.delete(`/references/${id}`), { success: 'Đã xóa.', refresh: ['references'] })
  const filtered = Boolean(filter.niche_id || filter.kind || filter.tag || request.search)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput label="Tìm tài liệu" className="w-full sm:w-60" value={search} onChange={setSearch} />
        <Select aria-label="Loại" className="w-40" value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value })} options={[['', 'Mọi loại'], ...Object.entries(KINDS)]} />
        {niches.length > 0 && <Select aria-label="Ngách" className="w-44" value={filter.niche_id} onChange={(e) => setFilter({ ...filter, niche_id: e.target.value })} options={[['', 'Mọi ngách'], ...niches.map((n): [number, string] => [n.id, n.name])]} />}
        {filter.tag && <Button size="sm" variant="ghost" onClick={() => setFilter({ ...filter, tag: '' })}>Bỏ lọc thẻ “{filter.tag}”</Button>}
        <Button className="ml-auto" icon={Plus} onClick={() => setDraft(BLANK)}>Thêm tài liệu</Button>
      </div>
      {query.error ? <Panel><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Panel> : !query.data ? <RowsSkeleton /> : !query.data.length ? (
        <Panel><EmptyState icon={BookmarkPlus} title={filtered ? 'Không có tài liệu nào khớp' : 'Chưa có tài liệu tham khảo'}>{!filtered && 'Lưu Page, kênh hoặc video bạn học hỏi, kèm điều rút ra. Ứng dụng không tự tải nội dung của họ.'}</EmptyState></Panel>
      ) : (
        <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,24rem),1fr))]">
          {query.data.map((r) => (
            <li key={r.id} className="flex min-w-0 flex-col rounded-xl border bg-panel p-5 shadow-card">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><h2 className="font-semibold [overflow-wrap:anywhere]">{r.name}</h2><p className="text-support text-muted">{[KINDS[r.kind], niches.find((n) => n.id === r.niche_id)?.name, r.source !== 'manual' && `từ ${SOURCES[r.source] ?? r.source}`].filter(Boolean).join(', ')}</p></div>
                <ActionMenu trigger={<IconButton label={`Thao tác với ${r.name}`} icon={MoreHorizontal} />} items={[
                  { label: 'Sửa', icon: Pencil, onSelect: () => setDraft(r) },
                  { label: 'Tạo ý tưởng', icon: Lightbulb, onSelect: () => setIdea({ ...BLANK_IDEA, topic: r.topic, format: r.format, niche_id: r.niche_id, notes: [`Tham khảo: ${r.name}`, r.url, r.lesson].filter(Boolean).join('\n') }) },
                  { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa tài liệu này?', body: r.name, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(r.id)) },
                ]} />
              </div>
              <dl className="mt-3 space-y-1.5 text-support">{([['Chủ đề', r.topic], ['Hook', r.hook], ['Định dạng', r.format], ['CTA', r.cta], ['Rút ra', r.lesson]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-20 shrink-0 text-muted">{k}</dt><dd className="line-clamp-4 min-w-0 [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
              {r.notes && <details className="mt-3 text-support"><summary className="cursor-pointer text-muted">Ghi chú</summary><p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{r.notes}</p></details>}
              <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">{r.tags.map((t) => <button key={t} type="button" aria-label={`Lọc theo thẻ ${t}`} onClick={() => setFilter({ ...filter, tag: t })}><Badge className="hover:text-ink">{t}</Badge></button>)}{r.url && <a href={r.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-support text-accent-soft hover:underline">Mở <ExternalLink size={13} /></a>}</div>
            </li>
          ))}
        </ul>
      )}
      {draft && <ReferenceDialog key={draft.id ?? 'new'} draft={draft} onClose={() => setDraft(null)} />}
      {idea && <IdeaDialog idea={idea} onClose={() => setIdea(null)} />}
    </>
  )
}

function ReferenceDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const niches = useNiches().data ?? []
  const [form, setForm] = useState(draft)
  const [tags, setTags] = useState(draft.tags.join(', '))
  const set = (change: Partial<Draft>) => setForm({ ...form, ...change })
  const badUrl = Boolean(form.url.trim()) && !/^https?:\/\//i.test(form.url.trim())
  const save = useAction(() => {
    const data = { ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, form[k as keyof Draft]])), tags: splitList(tags) }
    return draft.id ? api.put(`/references/${draft.id}`, data) : api.post('/references', data)
  }, { success: 'Đã lưu tài liệu.', refresh: ['references'], onDone: onClose })
  return (
    <Dialog open onClose={onClose} size="lg" title={draft.id ? 'Sửa tài liệu' : 'Thêm tài liệu tham khảo'} footer={<Button variant="primary" disabled={!form.name.trim() || badUrl} loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên" className="sm:col-span-2"><Input maxLength={300} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Liên kết" className="sm:col-span-2" error={badUrl ? 'Liên kết phải bắt đầu bằng https://' : undefined}><Input spellCheck={false} value={form.url} onChange={(e) => set({ url: e.target.value })} /></Field>
        <Field label="Loại"><Select value={form.kind} onChange={(e) => set({ kind: e.target.value as Reference['kind'] })} options={Object.entries(KINDS)} /></Field>
        <Field label="Ngách"><Select value={form.niche_id ?? ''} onChange={(e) => set({ niche_id: Number(e.target.value) || null })} options={[['', 'Chưa chọn'], ...niches.map((n): [number, string] => [n.id, n.name])]} /></Field>
        <Field label="Chủ đề"><Input maxLength={500} value={form.topic} onChange={(e) => set({ topic: e.target.value })} /></Field>
        <Field label="Định dạng"><Input maxLength={300} placeholder="Ví dụ: so sánh, mẹo nhanh" value={form.format} onChange={(e) => set({ format: e.target.value })} /></Field>
        <Field label="Hook"><Textarea rows={2} value={form.hook} onChange={(e) => set({ hook: e.target.value })} /></Field>
        <Field label="CTA"><Textarea rows={2} value={form.cta} onChange={(e) => set({ cta: e.target.value })} /></Field>
        <Field label="Điều rút ra" className="sm:col-span-2" hint="Học cách làm, không chép lại kịch bản hay video"><Textarea rows={3} value={form.lesson} onChange={(e) => set({ lesson: e.target.value })} /></Field>
        <Field label="Ghi chú hoặc kết quả từ AI" className="sm:col-span-2"><Textarea rows={4} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <Field label="Nguồn ghi chú"><Select value={form.source} onChange={(e) => set({ source: e.target.value })} options={Object.entries(SOURCES)} /></Field>
        <Field label="Thẻ" hint="Cách nhau bằng dấu phẩy"><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
      </div>
    </Dialog>
  )
}
