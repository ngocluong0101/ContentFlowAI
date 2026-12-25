/** Reusable reference text for the library, a Page or one video. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { BookText, FileUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { useAccounts, useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import { CONTEXT_KINDS } from '@/lib/labels'
import type { Context } from '@/types'

type Draft = Pick<Context, 'name' | 'kind' | 'content' | 'scope' | 'video_id' | 'account_id'> & { id?: number }

export function ContextManager({ videoId }: { videoId?: number }) {
  const { data } = useQuery({ queryKey: ['contexts'], queryFn: () => api.get<Context[]>('/contexts') })
  const accounts = useAccounts().data?.items ?? []
  const [draft, setDraft] = useState<Draft | null>(null)
  const confirm = useConfirm()
  const remove = useAction((id: number) => api.delete(`/contexts/${id}`), { success: 'Đã xóa ngữ cảnh.', refresh: ['contexts', 'render'] })
  const save = useAction(
    ({ id, ...body }: Draft) => (id ? api.put(`/contexts/${id}`, body) : api.post('/contexts', body)),
    { success: 'Đã lưu ngữ cảnh.', refresh: ['contexts', 'render'], onDone: () => setDraft(null) },
  )
  const visible = data?.filter((c) => c.scope !== 'video' || c.video_id === videoId) ?? []
  const scopeText = (c: Context) =>
    c.scope === 'video' ? 'Riêng video này' : c.scope === 'page' ? `Page ${accounts.find((a) => a.id === c.account_id)?.name ?? ''}` : 'Dùng chung'
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-support text-muted">Nội dung ở đây chỉ được dùng làm dữ liệu tham khảo trong prompt.</p>
        <Button size="sm" icon={Plus} onClick={() => setDraft({ name: '', kind: 'manual', content: '', scope: videoId ? 'video' : 'library', video_id: videoId ?? null, account_id: null })}>
          Thêm
        </Button>
      </div>
      {!data ? (
        <RowsSkeleton rows={2} />
      ) : visible.length ? (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
          {visible.map((context) => (
            <li key={context.id} className="flex items-start gap-1 rounded-lg border bg-canvas/40 py-2.5 pl-3.5 pr-1.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{context.name}</p>
                <p className="text-xs text-muted">{CONTEXT_KINDS[context.kind]}, {scopeText(context)}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted [overflow-wrap:anywhere]">{context.content}</p>
              </div>
              <IconButton label="Sửa ngữ cảnh" icon={Pencil} onClick={() => setDraft(context)} />
              <IconButton
                label="Xóa ngữ cảnh"
                icon={Trash2}
                onClick={() => void confirm({ title: 'Xóa ngữ cảnh này?', body: context.name, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(context.id))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={BookText} title="Chưa có ngữ cảnh">Dán ghi chú, kịch bản hoặc câu trả lời từ ChatGPT, Claude, Gemini để dùng lại.</EmptyState>
      )}
      {draft && <ContextDialog draft={draft} videoId={videoId} onChange={setDraft} onClose={() => setDraft(null)} onSave={() => save.mutate(pick(draft))} saving={save.isPending} />}
    </div>
  )
}

const pick = ({ id, name, kind, content, scope, video_id, account_id }: Draft): Draft => ({ id, name, kind, content, scope, video_id, account_id })

function ContextDialog(props: { draft: Draft; videoId?: number; onChange: (d: Draft) => void; onClose: () => void; onSave: () => void; saving: boolean }) {
  const { draft, onChange } = props
  const accounts = useAccounts().data?.items ?? []
  const file = useRef<HTMLInputElement>(null)
  const read = async (chosen: File | undefined) => {
    if (!chosen) return
    if (chosen.size > 500_000) return void toast.error('Tệp vượt quá 500 KB.')
    onChange({ ...draft, content: await chosen.text(), kind: 'file', name: draft.name || chosen.name })
  }
  const invalid = !draft.name.trim() || !draft.content.trim() || (draft.scope === 'page' && !draft.account_id)
  return (
    <Dialog
      open
      onClose={props.onClose}
      size="lg"
      title={draft.id ? 'Sửa ngữ cảnh' : 'Thêm ngữ cảnh'}
      footer={<Button variant="primary" disabled={invalid} loading={props.saving} onClick={props.onSave}>Lưu</Button>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên" className="sm:col-span-2"><Input value={draft.name} maxLength={300} onChange={(e) => onChange({ ...draft, name: e.target.value })} /></Field>
        <Field label="Nguồn"><Select value={draft.kind} onChange={(e) => onChange({ ...draft, kind: e.target.value })} options={Object.entries(CONTEXT_KINDS)} /></Field>
        <Field label="Phạm vi">
          <Select
            value={draft.scope}
            onChange={(e) => onChange({ ...draft, scope: e.target.value as Context['scope'] })}
            options={[['library', 'Dùng chung, chọn khi cần'], ...(props.videoId || draft.video_id ? [['video', 'Riêng video này'] as [string, string]] : []), ['page', 'Luôn kèm theo một Page']]}
          />
        </Field>
        {draft.scope === 'page' && (
          <Field label="Page"><Select value={draft.account_id ?? ''} onChange={(e) => onChange({ ...draft, account_id: Number(e.target.value) || null })} options={[['', 'Chọn Page'], ...accounts.map((a) => [a.id, a.name] as [number, string])]} /></Field>
        )}
        <Field label="Nội dung" className="sm:col-span-2"><Textarea rows={12} value={draft.content} onChange={(e) => onChange({ ...draft, content: e.target.value })} /></Field>
      </div>
      <Button size="sm" className="mt-3" icon={FileUp} onClick={() => file.current?.click()}>Đọc từ TXT, Markdown hoặc JSON</Button>
      <input ref={file} type="file" hidden accept=".txt,.md,.markdown,.json" onChange={(e) => (void read(e.target.files?.[0]), (e.target.value = ''))} />
    </Dialog>
  )
}
