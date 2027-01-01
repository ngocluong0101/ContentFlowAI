/** Niches: who the videos are for, and what they are about. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Lightbulb, MoreHorizontal, Pencil, Plus, Sparkles, Target, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Panel, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { TaskDialog } from '@/features/ai/TaskRunner'
import { PickMany } from '@/features/research/PickMany'
import { MARKETS, useNiches, useProducts } from '@/features/research/shared'
import { useAccounts, useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import { splitList } from '@/lib/utils'
import type { Niche } from '@/types/centers'

type Draft = Omit<Niche, 'id' | 'updated_at'> & { id?: number }
const BLANK: Draft = { name: '', market: 'vn', language: 'vi', audience: '', pillars: [], goal: '', needs: '', product_ids: [], account_ids: [], notes: '' }
const body = (n: Draft) => Object.fromEntries(Object.keys(BLANK).map((k) => [k, n[k as keyof Draft]]))

export function Niches() {
  const confirm = useConfirm()
  const navigate = useNavigate()
  const query = useNiches()
  const accounts = useAccounts().data?.items ?? []
  const [draft, setDraft] = useState<Draft | null>(null)
  const [asking, setAsking] = useState<Niche | null>(null)
  const remove = useAction((id: number) => api.delete(`/niches/${id}`), { success: 'Đã xóa ngách.', refresh: ['niches', 'references', 'ideas'] })
  const note = useAction(({ niche, text }: { niche: Niche; text: string }) => api.put(`/niches/${niche.id}`, { ...body(niche), notes: [niche.notes, text].filter(Boolean).join('\n\n') }), { success: 'Đã thêm vào ghi chú của ngách.', refresh: ['niches'] })
  if (query.error) return <Panel><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Panel>
  if (!query.data) return <RowsSkeleton />
  return (
    <>
      {query.data.length ? (
        <>
          <div className="mb-4 flex justify-end"><Button icon={Plus} onClick={() => setDraft(BLANK)}>Thêm ngách</Button></div>
          <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
            {query.data.map((n) => (
              <li key={n.id} className="flex min-w-0 flex-col rounded-xl border bg-panel p-5 shadow-card">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1"><h2 className="text-base font-semibold [overflow-wrap:anywhere]">{n.name}</h2><p className="text-support text-muted">{[MARKETS.find(([id]) => id === n.market)?.[1], accounts.filter((a) => n.account_ids.includes(a.id)).map((a) => a.name).join(', ')].filter(Boolean).join(', ')}</p></div>
                  <ActionMenu trigger={<IconButton label={`Thao tác với ${n.name}`} icon={MoreHorizontal} />} items={[
                    { label: 'Sửa', icon: Pencil, onSelect: () => setDraft(n) },
                    { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: `Xóa ngách “${n.name}”?`, body: 'Ý tưởng và tài liệu tham khảo vẫn được giữ, chỉ bỏ liên kết với ngách.', action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(n.id)) },
                  ]} />
                </div>
                {n.audience && <p className="mt-3 line-clamp-3 text-support">{n.audience}</p>}
                {n.pillars.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{n.pillars.map((p) => <Badge key={p} className="h-auto min-h-[22px] whitespace-normal">{p}</Badge>)}</div>}
                {n.notes && <details className="mt-3 text-support"><summary className="cursor-pointer text-muted">Ghi chú nghiên cứu</summary><p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{n.notes}</p></details>}
                <div className="mt-auto flex flex-wrap gap-1 pt-4"><Button size="sm" variant="ghost" icon={Lightbulb} onClick={() => void navigate(`/ideas?niche=${n.id}`)}>Xem ý tưởng</Button><Button size="sm" variant="ghost" icon={Sparkles} onClick={() => setAsking(n)}>Nghiên cứu với AI</Button></div>
              </li>
            ))}
          </ul>
        </>
      ) : <Panel><EmptyState icon={Target} title="Chưa có ngách nào" action={<Button variant="primary" icon={Plus} onClick={() => setDraft(BLANK)}>Thêm ngách</Button>}>Ghi người xem, nhu cầu và trụ cột nội dung một lần. AI dùng lại khi gợi ý ý tưởng và kịch bản.</EmptyState></Panel>}
      {draft && <NicheDialog key={draft.id ?? 'new'} draft={draft} onClose={() => setDraft(null)} />}
      {asking && <TaskDialog title={`Nghiên cứu “${asking.name}”`} only={['niche', 'ideas', 'series']} context={{ niche_id: asking.id }} canUse={() => true} useLabel="Thêm vào ghi chú" onClose={() => setAsking(null)} onUse={async ({ task, values, ideas }) => {
        if (task.result !== 'ideas') return note.mutateAsync({ niche: asking, text: String(values.text ?? '') })
        await api.post('/ideas', { items: ideas.map((i) => ({ ...i, niche_id: asking.id })) })
        void navigate(`/ideas?niche=${asking.id}`)
      }} />}
    </>
  )
}

function NicheDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const [form, setForm] = useState(draft)
  const [pillars, setPillars] = useState(draft.pillars.join('\n'))
  const set = (change: Partial<Draft>) => setForm({ ...form, ...change })
  const products = useProducts()
  const accounts = useAccounts().data?.items ?? []
  const save = useAction(() => {
    const data = { ...body(form), pillars: splitList(pillars, /\n+/) }
    return draft.id ? api.put(`/niches/${draft.id}`, data) : api.post('/niches', data)
  }, { success: 'Đã lưu ngách.', refresh: ['niches'], onDone: onClose })
  return (
    <Dialog open onClose={onClose} size="lg" title={draft.id ? 'Sửa ngách' : 'Thêm ngách'} footer={<Button variant="primary" disabled={!form.name.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu ngách</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên ngách" className="sm:col-span-2"><Input maxLength={200} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Thị trường"><Select value={form.market} onChange={(e) => set({ market: e.target.value as Niche['market'] })} options={MARKETS} /></Field>
        <Field label="Ngôn ngữ" hint="Ví dụ: vi, en"><Input maxLength={20} value={form.language} onChange={(e) => set({ language: e.target.value })} /></Field>
        <Field label="Người xem"><Textarea rows={3} value={form.audience} onChange={(e) => set({ audience: e.target.value })} /></Field>
        <Field label="Nhu cầu và băn khoăn của họ"><Textarea rows={3} value={form.needs} onChange={(e) => set({ needs: e.target.value })} /></Field>
        <Field label="Trụ cột nội dung" hint="Mỗi dòng một trụ cột"><Textarea rows={3} value={pillars} onChange={(e) => setPillars(e.target.value)} /></Field>
        <Field label="Mục tiêu kinh doanh"><Textarea rows={3} value={form.goal} onChange={(e) => set({ goal: e.target.value })} /></Field>
        <PickMany label="Sản phẩm tiềm năng" items={products} value={form.product_ids} onChange={(product_ids) => set({ product_ids })} empty="Chưa có sản phẩm nào." />
        <PickMany label="Page và kênh" items={accounts} value={form.account_ids} onChange={(account_ids) => set({ account_ids })} empty="Chưa kết nối tài khoản nào." />
        <Field label="Ghi chú nghiên cứu" className="sm:col-span-2"><Textarea rows={5} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  )
}
