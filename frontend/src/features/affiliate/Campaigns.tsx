/**
 * Campaigns group products under one Sub ID. They are part of the user settings; the Sub ID links them to imported reports.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery } from '@tanstack/react-query'
import { CalendarRange, ChartNoAxesColumn, Hash, Megaphone, MoreHorizontal, Package, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, RowsSkeleton } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { CampaignDetail } from '@/features/affiliate/CampaignDetail'
import { Performance } from '@/features/affiliate/Performance'
import { PickMany } from '@/features/research/PickMany'
import { useAccounts, useAction, useSettings, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Tone } from '@/lib/labels'
import { toWall } from '@/lib/time'
import { fold } from '@/lib/utils'
import type { Campaign, Paged, Product } from '@/types'

const day = (date: string | null) => date?.split('-').reverse().join('/')
function phase(campaign: Campaign, today: string): [string, Tone] {
  if (campaign.starts_on && campaign.starts_on > today) return ['Sắp chạy', 'info']
  if (campaign.ends_on && campaign.ends_on < today) return ['Đã kết thúc', 'neutral']
  return ['Đang chạy', 'good']
}

export function Campaigns({ onImport }: { onImport: () => void }) {
  const { zone } = useZone()
  const meta = useAffiliateMeta()
  const settings = useSettings().data?.values
  const campaigns = settings?.affiliate_campaigns ?? []
  const products = useQuery({ queryKey: ['products', 'picker', 'all'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { page_size: 200 }) }).data?.items
  const [draft, setDraft] = useState<Campaign | null>(null)
  const [viewing, setViewing] = useState<Campaign | null>(null)
  const [opened, setOpened] = useState<Campaign | null>(null)
  const accounts = useAccounts().data?.items ?? []
  const confirm = useConfirm()
  const save = useAction((next: Campaign[]) => api.patch('/settings', { affiliate_campaigns: next }), { success: 'Đã lưu chiến dịch.', refresh: ['settings'], onDone: () => setDraft(null) })
  const create = () => setDraft({ id: crypto.randomUUID(), name: '', network: 'shopee', sub_id: '', product_ids: [], account_ids: [], market: '', series: '', starts_on: null, ends_on: null, note: '' })
  const today = toWall(new Date(), zone).slice(0, 10)
  if (!settings) return <RowsSkeleton />
  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-muted">Gom sản phẩm theo đợt quảng bá. Dùng cùng một Sub ID khi tạo link trên trang Affiliate để ghép đơn hàng trong báo cáo với chiến dịch.</p>
        {campaigns.length > 0 && <Button icon={Plus} onClick={create}>Thêm chiến dịch</Button>}
      </div>
      {!campaigns.length ? (
        <EmptyState icon={Megaphone} title="Chưa có chiến dịch nào" action={<Button variant="primary" icon={Plus} onClick={create}>Thêm chiến dịch</Button>} />
      ) : (
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]">
          {campaigns.map((c) => {
            const [label, tone] = phase(c, today)
            const names = c.product_ids.map((id) => products?.find((p) => p.id === id)?.name).filter(Boolean)
            return (
              <li key={c.id} className="flex min-w-0 flex-col rounded-xl border bg-canvas/40">
                <div className="flex items-start gap-2 pl-4 pr-2 pt-3">
                  <div className="min-w-0 flex-1 pt-1">
                    <p className="truncate text-base font-semibold">{c.name}</p>
                    <p className="text-support text-muted">{meta?.networks[c.network] ?? c.network}</p>
                  </div>
                  <Badge tone={tone} className="mt-1.5">{label}</Badge>
                  <ActionMenu
                    trigger={<IconButton label={`Thao tác với ${c.name}`} icon={MoreHorizontal} />}
                    items={[
                      { label: 'Sửa', icon: Pencil, onSelect: () => setDraft(c) },
                      { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa chiến dịch này?', body: `${c.name}. Sản phẩm và báo cáo vẫn được giữ.`, action: 'Xóa', danger: true }).then((ok) => ok && save.mutate(campaigns.filter((x) => x.id !== c.id))) },
                    ]}
                  />
                </div>
                <dl className="flex-1 space-y-2 px-4 py-3 text-support">
                  <div className="flex gap-2"><dt className="shrink-0 text-muted"><CalendarRange size={15} className="mt-0.5" aria-label="Thời gian" /></dt><dd>{c.starts_on || c.ends_on ? [c.starts_on && `từ ${day(c.starts_on)}`, c.ends_on && `đến ${day(c.ends_on)}`].filter(Boolean).join(' ') : 'Không giới hạn thời gian'}</dd></div>
                  <div className="flex gap-2"><dt className="shrink-0 text-muted"><Hash size={15} className="mt-0.5" aria-label="Sub ID" /></dt><dd className="min-w-0 truncate">{c.sub_id || <span className="text-muted">Chưa đặt Sub ID</span>}</dd></div>
                  <div className="flex gap-2"><dt className="shrink-0 text-muted"><Package size={15} className="mt-0.5" aria-label="Sản phẩm" /></dt><dd className="line-clamp-2">{names.length ? names.join(', ') : <span className="text-muted">Chưa chọn sản phẩm</span>}</dd></div>
                  {(c.account_ids.length > 0 || c.series) && <p className="flex flex-wrap items-center gap-x-3 gap-y-1">{accounts.filter((a) => c.account_ids.includes(a.id)).map((a) => <span key={a.id} className="inline-flex items-center gap-1.5"><PlatformIcon platform={a.platform} /> {a.name}</span>)}{c.series && <span className="text-muted">Loạt bài: {c.series}</span>}</p>}
                  {c.note && <p className="line-clamp-3 whitespace-pre-wrap text-muted">{c.note}</p>}
                </dl>
                <div className="flex flex-wrap border-t p-1.5"><Button size="sm" variant="ghost" className="flex-1" icon={Megaphone} onClick={() => setOpened(c)}>Tổng hợp</Button><Button size="sm" variant="ghost" className="flex-1" icon={ChartNoAxesColumn} disabled={!c.sub_id} onClick={() => setViewing(c)}>{c.sub_id ? 'Xem hiệu quả' : 'Cần Sub ID để xem hiệu quả'}</Button></div>
              </li>
            )
          })}
        </ul>
      )}
      {draft && <CampaignDialog draft={draft} products={products ?? []} networks={meta?.networks ?? {}} saving={save.isPending} onClose={() => setDraft(null)} onSave={(c) => save.mutate(campaigns.some((x) => x.id === c.id) ? campaigns.map((x) => (x.id === c.id ? c : x)) : [...campaigns, c])} />}
      {opened && <CampaignDetail campaign={opened} onClose={() => setOpened(null)} />}
      {viewing && (
        <Dialog open onClose={() => setViewing(null)} size="xl" title={viewing.name} description={`Các dòng báo cáo mang Sub ID “${viewing.sub_id}”`}>
          <Performance compact subId={viewing.sub_id} onImport={onImport} />
        </Dialog>
      )}
    </div>
  )
}

function CampaignDialog(props: { draft: Campaign; products: Product[]; networks: Record<string, string>; saving: boolean; onClose: () => void; onSave: (campaign: Campaign) => void }) {
  const [form, setForm] = useState(props.draft)
  const [search, setSearch] = useState('')
  const set = (change: Partial<Campaign>) => setForm({ ...form, ...change })
  const backwards = Boolean(form.starts_on && form.ends_on && form.ends_on < form.starts_on)
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected' || form.account_ids.includes(a.id)) ?? []
  const shown = props.products.filter((p) => fold(p.name).includes(fold(search.trim())))
  return (
    <Dialog
      open
      onClose={props.onClose}
      size="lg"
      title={props.draft.name ? 'Sửa chiến dịch' : 'Thêm chiến dịch'}
      footer={<Button variant="primary" loading={props.saving} disabled={!form.name.trim() || backwards} onClick={() => props.onSave({ ...form, name: form.name.trim(), sub_id: form.sub_id.trim() })}>Lưu</Button>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên chiến dịch" className="sm:col-span-2"><Input value={form.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Nền tảng Affiliate"><Select value={form.network} onChange={(e) => set({ network: e.target.value })} options={Object.entries(props.networks)} /></Field>
        <Field label="Sub ID" hint="Trùng với Sub ID bạn đặt khi tạo link"><Input spellCheck={false} maxLength={200} value={form.sub_id} onChange={(e) => set({ sub_id: e.target.value })} /></Field>
        <Field label="Bắt đầu"><Input type="date" value={form.starts_on ?? ''} onChange={(e) => set({ starts_on: e.target.value || null })} /></Field>
        <Field label="Kết thúc" error={backwards ? 'Ngày kết thúc phải sau ngày bắt đầu' : undefined}><Input type="date" value={form.ends_on ?? ''} onChange={(e) => set({ ends_on: e.target.value || null })} /></Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-support font-medium text-muted">Sản phẩm ({form.product_ids.length} đã chọn)</legend>
          {props.products.length > 8 && <SearchInput label="Tìm sản phẩm" className="mb-2" value={search} onChange={setSearch} />}
          <div className="relative max-h-56 space-y-2.5 overflow-y-auto rounded-lg border p-3.5">
            {shown.map((p) => <Checkbox key={p.id} label={p.name} checked={form.product_ids.includes(p.id)} onChange={(on) => set({ product_ids: on ? [...form.product_ids, p.id] : form.product_ids.filter((id) => id !== p.id) })} />)}
            {!shown.length && <p className="text-support text-muted">Không có sản phẩm nào.</p>}
          </div>
        </fieldset>
        <PickMany label="Page và kênh" items={accounts} value={form.account_ids} onChange={(account_ids) => set({ account_ids })} empty="Chưa kết nối tài khoản nào." />
        <div className="space-y-4">
          <Field label="Thị trường"><Select value={form.market} onChange={(e) => set({ market: e.target.value as Campaign['market'] })} options={[['', 'Chưa chọn'], ['vn', 'Việt Nam'], ['global', 'Quốc tế']]} /></Field>
          <Field label="Loạt bài"><Input maxLength={200} value={form.series} onChange={(e) => set({ series: e.target.value })} /></Field>
        </div>
        <Field label="Ghi chú" className="sm:col-span-2"><Textarea rows={2} maxLength={2000} value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      </div>
    </Dialog>
  )
}
