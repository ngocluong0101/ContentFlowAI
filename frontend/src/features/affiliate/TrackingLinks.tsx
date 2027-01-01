/**
 * Affiliate links made for one video or Page. Their Sub ID is what ties an order back to the video.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Copy, Link2, MoreHorizontal, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, Notice, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, SearchInput, Segmented, Select } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { useAccounts, useAction, useSettings, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { toWall, wallToIso } from '@/lib/time'
import { copyText, fold } from '@/lib/utils'
import type { Paged, Product, TrackingLink, Video } from '@/types'

type Draft = Omit<TrackingLink, 'id' | 'created_at' | 'product_name' | 'video_name' | 'page_name' | 'published' | 'warnings'>
const EMPTY: Draft = { network: 'shopee', label: '', url: '', sub_id: '', product_id: null, video_id: null, account_id: null, campaign_id: '', status: 'active', starts_at: null, ends_at: null }
const REFRESH = ['tracking-links', 'revenue', 'content', 'video', 'videos', 'jobs']
const toDraft = (link: TrackingLink): Draft => Object.fromEntries(Object.keys(EMPTY).map((key) => [key, link[key as keyof Draft]])) as unknown as Draft

function useLinkActions(onEdit: (link: TrackingLink) => void) {
  const confirm = useConfirm()
  const save = useAction((link: TrackingLink) => api.put(`/affiliate/links/${link.id}`, toDraft(link)), { success: 'Đã cập nhật link.', refresh: REFRESH })
  const remove = useAction((id: number) => api.delete(`/affiliate/links/${id}`), { success: 'Đã xóa link.', refresh: REFRESH })
  return (link: TrackingLink) => [
    { label: 'Sao chép link', icon: Copy, onSelect: () => void copyText(link.url, 'Đã sao chép link.') },
    { label: 'Sửa', icon: Pencil, onSelect: () => onEdit(link) },
    link.status === 'active'
      ? { label: 'Lưu trữ', icon: Archive, onSelect: () => save.mutate({ ...link, status: 'archived' }) }
      : { label: 'Dùng lại', icon: ArchiveRestore, onSelect: () => save.mutate({ ...link, status: 'active' }) },
    !link.published && { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa link này?', body: link.label || link.url, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(link.id)) },
  ]
}

export function TrackingLinks() {
  const [status, setStatus] = useState<'active' | 'archived'>('active')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<TrackingLink | 'new' | null>(null)
  const meta = useAffiliateMeta()
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const links = useQuery({ queryKey: ['tracking-links', status], queryFn: () => api.get<TrackingLink[]>('/affiliate/links', { status }) }).data
  const menu = useLinkActions(setEditing)
  const wanted = fold(search.trim())
  const shown = links?.filter((l) => fold([l.label, l.sub_id, l.product_name, l.video_name, l.url].join(' ')).includes(wanted))
  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="w-full max-w-3xl text-muted">Tạo link trên trang Affiliate chính thức với Sub ID riêng cho từng video, rồi dán vào đây. Link này thay link chung của sản phẩm khi đăng, và đơn hàng được quy về đúng video.</p>
        <SearchInput label="Tìm link" className="w-full sm:w-64" value={search} onChange={setSearch} />
        <Segmented label="Tình trạng link" value={status} onChange={setStatus} options={[{ value: 'active', label: 'Đang dùng' }, { value: 'archived', label: 'Lưu trữ' }]} />
        <Button className="sm:ml-auto" icon={Plus} onClick={() => setEditing('new')}>Thêm link</Button>
      </div>
      {!shown ? <RowsSkeleton rows={3} /> : !shown.length ? (
        <EmptyState icon={Link2} title={links!.length ? 'Không có link nào khớp' : status === 'active' ? 'Chưa có link theo dõi' : 'Chưa lưu trữ link nào'}>{!links!.length && status === 'active' && 'Khi chưa có, bài đăng dùng link chung của sản phẩm và đơn hàng chưa thể quy nguồn theo video.'}</EmptyState>
      ) : (
        <ul className="divide-y rounded-xl border">
          {shown.map((link) => (
            <li key={link.id} className="flex items-start gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium [overflow-wrap:anywhere]">{link.label || link.product_name || 'Link chưa đặt tên'}</p>
                <p className="truncate text-support text-muted">{link.url}</p>
                <p className="flex flex-wrap gap-1.5">
                  <Badge>{meta?.networks[link.network] ?? link.network}</Badge>
                  {link.sub_id && <Badge tone="accent">Sub ID: {link.sub_id}</Badge>}
                  {link.published > 0 && <Badge tone="good">Đã đăng {link.published} bài</Badge>}
                  {link.campaign_id && <Badge>{campaigns.find((c) => c.id === link.campaign_id)?.name ?? 'Chiến dịch đã xóa'}</Badge>}
                </p>
                <p className="text-support text-muted">{link.video_name ? `Video ${link.video_name}` : 'Chưa gắn video'}{link.page_name && `, chỉ cho Page ${link.page_name}`}</p>
                {link.warnings.map((w) => <p key={w} className="flex items-start gap-1.5 text-support text-warn"><TriangleAlert size={14} className="mt-0.5 shrink-0" />{w}</p>)}
              </div>
              <ActionMenu trigger={<IconButton label={`Thao tác với ${link.label || link.sub_id || 'link'}`} icon={MoreHorizontal} />} items={menu(link)} />
            </li>
          ))}
        </ul>
      )}
      {editing && <LinkDialog link={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** Links of the video open in the Studio. */
export function VideoLinks({ videoId, productIds }: { videoId: number; productIds: number[] }) {
  const [editing, setEditing] = useState<TrackingLink | 'new' | null>(null)
  const links = useQuery({ queryKey: ['tracking-links', 'video', videoId], queryFn: () => api.get<TrackingLink[]>('/affiliate/links', { video_id: videoId, status: 'active' }) }).data
  const menu = useLinkActions(setEditing)
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Link riêng cho video này</h3><Button size="sm" icon={Plus} onClick={() => setEditing('new')}>Thêm link</Button></div>
      {links?.length ? (
        <ul className="divide-y rounded-lg border">{links.map((l) => <li key={l.id} className="flex items-center gap-2 py-2 pl-3.5 pr-1.5"><div className="min-w-0 flex-1"><p className="truncate">{l.product_name || l.label || l.url}</p><p className="truncate text-xs text-muted">{l.sub_id ? `Sub ID: ${l.sub_id}` : 'Chưa có Sub ID'}{l.page_name && `, ${l.page_name}`}</p></div><ActionMenu trigger={<IconButton label={`Thao tác với link ${l.sub_id || l.id}`} icon={MoreHorizontal} />} items={menu(l)} /></li>)}</ul>
      ) : <p className="text-support text-muted">Đang dùng link chung của sản phẩm, nên chưa thể quy nguồn đơn hàng theo video.</p>}
      {editing && <LinkDialog link={editing === 'new' ? null : editing} preset={{ video_id: videoId, product_id: productIds[0] ?? null }} onClose={() => setEditing(null)} />}
    </section>
  )
}

export function LinkDialog({ link, preset, onClose }: { link: TrackingLink | null; preset?: Partial<Draft>; onClose: () => void }) {
  const { zone } = useZone()
  const meta = useAffiliateMeta()
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected') ?? []
  const products = useQuery({ queryKey: ['products', 'picker', 'all'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { page_size: 200 }) }).data?.items ?? []
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
  const [form, setForm] = useState<Draft>(link ? toDraft(link) : { ...EMPTY, ...preset })
  const set = (change: Partial<Draft>) => setForm((f) => ({ ...f, ...change }))
  const frozen = Boolean(link?.published)
  const save = useAction(
    () => (link ? api.put<TrackingLink>(`/affiliate/links/${link.id}`, form) : api.post<TrackingLink>('/affiliate/links', form)),
    { success: 'Đã lưu link.', refresh: REFRESH, onDone: onClose },
  )
  const id = (value: string) => (value ? Number(value) : null)
  const day = (iso: string | null) => (iso ? toWall(iso, zone).slice(0, 10) : '')
  const midnight = (date: string) => (date ? wallToIso(`${date}T00:00`, zone) : null)
  const withCurrent = (items: [number, string][], current: number | null, name?: string): [string | number, string][] => [['', 'Không chọn'], ...(current && !items.some(([i]) => i === current) ? [[current, name || `Số ${current}`] as [number, string]] : []), ...items]
  return (
    <Dialog open onClose={onClose} size="lg" title={link ? 'Sửa link theo dõi' : 'Thêm link theo dõi'} footer={<Button variant="primary" loading={save.isPending} disabled={!form.url.trim()} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {frozen && <div className="sm:col-span-2"><Notice>Link đã xuất hiện trong bài đăng nên link, Sub ID, sản phẩm, video và Page không đổi được. Muốn đổi, hãy lưu trữ rồi tạo link mới.</Notice></div>}
        <Field label="Affiliate Link" className="sm:col-span-2" hint="Ứng dụng giữ nguyên link, không tự thêm tham số"><Input type="url" spellCheck={false} disabled={frozen} value={form.url} onChange={(e) => set({ url: e.target.value })} /></Field>
        <Field label="Nền tảng Affiliate"><Select disabled={frozen} value={form.network} onChange={(e) => set({ network: e.target.value })} options={Object.entries(meta?.networks ?? {})} /></Field>
        <Field label="Sub ID" hint="Chép đúng như trong báo cáo của nền tảng"><Input spellCheck={false} disabled={frozen} maxLength={300} value={form.sub_id} onChange={(e) => set({ sub_id: e.target.value })} /></Field>
        <Field label="Sản phẩm"><Select disabled={frozen} value={form.product_id ?? ''} onChange={(e) => set({ product_id: id(e.target.value) })} options={withCurrent(products.map((p) => [p.id, p.name]), form.product_id, link?.product_name)} /></Field>
        <Field label="Video"><Select disabled={frozen} value={form.video_id ?? ''} onChange={(e) => set({ video_id: id(e.target.value) })} options={withCurrent(videos.map((v) => [v.id, v.name]), form.video_id, link?.video_name)} /></Field>
        <Field label="Page"><Select disabled={frozen} value={form.account_id ?? ''} onChange={(e) => set({ account_id: id(e.target.value) })} options={[['', 'Mọi Page'], ...accounts.map((a) => [a.id, a.name] as [number, string])]} /></Field>
        <Field label="Chiến dịch"><Select value={form.campaign_id} onChange={(e) => set({ campaign_id: e.target.value })} options={[['', 'Không chọn'], ...campaigns.map((c) => [c.id, c.name] as [string, string])]} /></Field>
        <Field label="Tên gợi nhớ" className="sm:col-span-2"><Input maxLength={200} value={form.label} onChange={(e) => set({ label: e.target.value })} /></Field>
        <Field label="Tính đơn từ ngày" hint="Dùng khi Sub ID từng được dùng cho việc khác"><Input type="date" value={day(form.starts_at)} onChange={(e) => set({ starts_at: midnight(e.target.value) })} /></Field>
        <Field label="Đến trước ngày"><Input type="date" value={day(form.ends_at)} onChange={(e) => set({ ends_at: midnight(e.target.value) })} /></Field>
      </div>
    </Dialog>
  )
}
