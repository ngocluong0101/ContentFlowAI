/** Product library: cards or table, edit, link to videos, CSV export. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Copy, Download, ExternalLink, EyeOff, FileUp, Film, LayoutGrid, MoreHorizontal, Package, Pencil, Percent, Rows3, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Notice, Pager, RowsSkeleton, Skeleton, Table, Td, Th } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Segmented, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { AssetPicker } from '@/features/studio/ProcessPanel'
import { useAction, useDebounced, useStored, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { toWall, wallToIso } from '@/lib/time'
import { cn, copyText, downloadCsv } from '@/lib/utils'
import type { Asset, Paged, Product, Video } from '@/types'

function ProductImage({ product, className }: { product: Product; className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-raised', className)}>
      {product.image_asset_id ? <img src={`/api/assets/${product.image_asset_id}/file`} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Package size={20} strokeWidth={1.6} className="text-muted" />}
    </span>
  )
}

type ProductDraft = Omit<Product, 'id' | 'video_count'> & { id?: number }
const GRID = 'grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]'
const empty: ProductDraft = { name: '', category: '', network: 'shopee', external_id: '', price_vnd: null, commission_rate: null, description: '', benefits: '', target_audience: '', image_url: '', image_asset_id: null, product_url: '', affiliate_url: '', notes: '', price_checked_at: null, commission_source: '', market: '', selling_points: '', verified_claims: '', is_active: true }

export function Products({ onImport }: { onImport: () => void }) {
  const meta = useAffiliateMeta()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useStored<'grid' | 'list'>('products-view', 'grid')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [network, setNetwork] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<ProductDraft | null>(null)
  const [linking, setLinking] = useState<Product | null>(null)
  const term = useDebounced(search)
  const confirm = useConfirm()
  const query = useQuery({ queryKey: ['products', term, category, network, page], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { search: term, category, network, page, page_size: 48 }), placeholderData: keepPreviousData })
  const linked = Number(params.get('product')) || null
  const wanted = useQuery({ queryKey: ['products', 'detail', linked], queryFn: () => api.get<Product>(`/affiliate/products/${linked}`), enabled: linked !== null }).data
  const draft = editing ?? (params.get('new') ? empty : linked && wanted ? wanted : null)
  const close = () => {
    setEditing(null)
    setParams((p) => (p.delete('new'), p.delete('product'), p), { replace: true })
  }
  const remove = useAction((id: number) => api.delete(`/affiliate/products/${id}`), { success: 'Đã xóa sản phẩm.', refresh: ['products', 'affiliate-meta', 'content', 'jobs'] })
  const exportAll = useAction(
    async () => {
      const rows: Product[] = []
      for (let next = 1; ; next++) {
        const part = await api.get<Paged<Product>>('/affiliate/products', { search: term, category, network, page: next, page_size: 200 })
        rows.push(...part.items)
        if (rows.length >= part.total || !part.items.length) return rows
      }
    },
    {
      onDone: (rows) =>
        downloadCsv('san-pham-affiliate.csv', [
          ['Tên sản phẩm', 'Mã sản phẩm', 'Mạng', 'Danh mục', 'Giá', 'Hoa hồng (%)', 'Affiliate Link', 'Link sản phẩm', 'Số video', 'Đang dùng', 'Ngày xem giá', 'Nguồn hoa hồng', 'Điểm bán hàng', 'Thông tin đã kiểm chứng'],
          ...rows.map((p) => [p.name, p.external_id, meta?.networks[p.network] ?? p.network, p.category, p.price_vnd, p.commission_rate, p.affiliate_url, p.product_url, p.video_count, p.is_active ? 'Có' : 'Không', p.price_checked_at?.slice(0, 10), p.commission_source, p.selling_points, p.verified_claims]),
        ]),
    },
  )
  const filtered = Boolean(term || category || network)
  const copyLink = (p: Product) => void copyText(p.affiliate_url, 'Đã sao chép Affiliate Link.')
  const menu = (p: Product) => (
    <ActionMenu
      trigger={<IconButton label={`Thao tác với ${p.name}`} icon={MoreHorizontal} />}
      items={[
        { label: 'Sửa', icon: Pencil, onSelect: () => setEditing(p) },
        { label: 'Gắn vào video', icon: Film, onSelect: () => setLinking(p) },
        Boolean(p.product_url) && { label: 'Mở trang sản phẩm', icon: ExternalLink, onSelect: () => window.open(p.product_url, '_blank', 'noreferrer') },
        { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa sản phẩm này?', body: `${p.name}.${p.video_count ? ` Sản phẩm được gỡ khỏi ${p.video_count} video; nội dung đã duyệt có sản phẩm này cần duyệt lại.` : ''} Số liệu báo cáo vẫn được giữ.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(p.id)) },
      ]}
    />
  )
  const items = query.data?.items
  return (
    <div className="p-5">
      {(!items || items.length > 0 || filtered || search) && <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput label="Tìm sản phẩm" className="w-full sm:w-60" value={search} onChange={(v) => (setSearch(v), setPage(1))} />
        {Boolean(meta?.categories.length) && <Select aria-label="Danh mục" className="w-44" value={category} onChange={(e) => (setCategory(e.target.value), setPage(1))} options={[['', 'Mọi danh mục'], ...meta!.categories.map((c) => [c, c] as [string, string])]} />}
        <Select aria-label="Nền tảng" className="w-40" value={network} onChange={(e) => (setNetwork(e.target.value), setPage(1))} options={[['', 'Mọi nền tảng'], ...Object.entries(meta?.networks ?? {})]} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="ghost" icon={FileUp} onClick={onImport}>Nhập từ tệp</Button>
          <Button variant="ghost" icon={Download} disabled={!query.data?.total} loading={exportAll.isPending} onClick={() => exportAll.mutate(undefined)}>Xuất CSV</Button>
          <Segmented label="Kiểu hiển thị" value={view} onChange={setView} options={[{ value: 'grid', label: 'Dạng thẻ', icon: LayoutGrid, iconOnly: true }, { value: 'list', label: 'Dạng bảng', icon: Rows3, iconOnly: true }]} />
        </div>
      </div>}
      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !items ? (
        <div className={GRID}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-56 rounded-xl" />)}</div>
      ) : !items.length ? (
        <EmptyState icon={Package} title={filtered ? 'Không có sản phẩm nào khớp' : 'Chưa có sản phẩm'} action={filtered
          ? <Button onClick={() => { setNetwork(''); setCategory(''); setSearch(''); setPage(1) }}>Xóa bộ lọc</Button>
          : <Button icon={FileUp} onClick={onImport}>Nhập từ tệp</Button>}>{!filtered && 'Thêm từng sản phẩm hoặc nhập danh sách từ CSV, Excel, JSON.'}</EmptyState>
      ) : view === 'grid' ? (
        <ul className={GRID}>
          {items.map((p) => (
            <li key={p.id} className={cn('flex min-w-0 flex-col overflow-hidden rounded-xl border bg-canvas/40 transition-colors hover:border-line-strong', !p.is_active && 'opacity-75')}>
              <div className="flex gap-3.5 p-3.5">
                <ProductImage product={p} className="h-20 w-20 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <button type="button" className="line-clamp-2 text-left font-semibold leading-snug hover:text-accent-soft" onClick={() => setEditing(p)}>{p.name}</button>
                  <p className="mt-0.5 truncate text-support text-muted">{[meta?.networks[p.network] ?? p.network, p.category].filter(Boolean).join(', ')}</p>
                  <p className="mt-1.5 text-base font-semibold tabular-nums">{p.price_vnd == null ? <span className="text-support font-normal text-muted">Chưa có giá</span> : formatVnd(p.price_vnd)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 px-3.5 pb-3.5">
                {p.commission_rate != null && <Badge tone="good" icon={Percent}>Hoa hồng {p.commission_rate.toLocaleString('vi-VN')}%</Badge>}
                <Badge icon={Film}>{p.video_count} video</Badge>
                {!p.is_active && <Badge icon={EyeOff}>Ngừng dùng</Badge>}
              </div>
              <div className="mt-auto flex items-center gap-1 border-t py-1.5 pl-3.5 pr-1.5">
                {p.affiliate_url ? (
                  <button type="button" onClick={() => copyLink(p)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-1 text-left text-support text-muted transition-colors hover:text-ink" aria-label={`Sao chép Affiliate Link của ${p.name}`}>
                    <Copy size={14} className="shrink-0" /><span className="truncate">{p.affiliate_url.replace(/^https?:\/\//, '')}</span>
                  </button>
                ) : (
                  <span className="flex flex-1 items-center gap-1.5 text-support text-warn"><TriangleAlert size={14} /> Chưa có Affiliate Link</span>
                )}
                {menu(p)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table head={<><Th>Sản phẩm</Th><Th>Nền tảng</Th><Th right>Giá</Th><Th right>Hoa hồng</Th><Th>Affiliate Link</Th><Th right>Video</Th><Th /></>}>
            {items.map((p) => (
              <tr key={p.id} className="transition-colors hover:bg-raised/40">
                <Td className="min-w-60"><button type="button" className="flex items-center gap-3 text-left" onClick={() => setEditing(p)}><ProductImage product={p} className="h-10 w-10 rounded-md" /><span><span className="line-clamp-2 font-medium hover:text-accent-soft">{p.name}</span><span className="text-xs text-muted">{[p.category, !p.is_active && 'Ngừng dùng'].filter(Boolean).join(', ')}</span></span></button></Td>
                <Td className="whitespace-nowrap text-muted">{meta?.networks[p.network] ?? p.network}</Td>
                <Td right className="whitespace-nowrap">{formatVnd(p.price_vnd)}</Td>
                <Td right>{p.commission_rate == null ? '—' : `${p.commission_rate.toLocaleString('vi-VN')}%`}</Td>
                <Td>{p.affiliate_url ? <span className="flex items-center gap-1"><span className="max-w-44 truncate text-xs text-muted">{p.affiliate_url}</span><IconButton label="Sao chép Affiliate Link" icon={Copy} onClick={() => copyLink(p)} /></span> : <span className="text-xs text-warn">Chưa có</span>}</Td>
                <Td right>{p.video_count}</Td>
                <Td className="py-1.5">{menu(p)}</Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
      {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
      {draft && <ProductDialog key={draft.id ?? 'new'} draft={draft} onClose={close} />}
      {linking && <LinkDialog product={linking} onClose={() => setLinking(null)} />}
    </div>
  )
}

function ProductDialog({ draft, onClose }: { draft: ProductDraft; onClose: () => void }) {
  const meta = useAffiliateMeta()
  const assets = useQuery({ queryKey: ['assets'], queryFn: () => api.get<Asset[]>('/assets') }).data ?? []
  const [form, setForm] = useState<ProductDraft>(draft)
  const set = (change: Partial<ProductDraft>) => setForm({ ...form, ...change })
  const save = useAction(
    () => {
      const body = Object.fromEntries(Object.keys(empty).map((key) => [key, form[key as keyof typeof empty]]))
      return draft.id ? api.put(`/affiliate/products/${draft.id}`, body) : api.post('/affiliate/products', body)
    },
    { success: 'Đã lưu sản phẩm.', refresh: ['products', 'affiliate-meta', 'content', 'jobs', 'render'], onDone: onClose },
  )
  const { zone } = useZone()
  const number = (text: string) => (text === '' ? null : Number(text))
  return (
    <Dialog open onClose={onClose} size="lg" title={draft.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'} footer={<Button variant="primary" loading={save.isPending} disabled={!form.name.trim()} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên sản phẩm" className="sm:col-span-2"><Input value={form.name} maxLength={500} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Affiliate Link" className="sm:col-span-2" hint="Dán đúng link bạn tạo trên trang Affiliate. Ứng dụng không rút gọn và không sửa tham số theo dõi."><Input spellCheck={false} value={form.affiliate_url} onChange={(e) => set({ affiliate_url: e.target.value })} /></Field>
        <Field label="Link sản phẩm"><Input spellCheck={false} value={form.product_url} onChange={(e) => set({ product_url: e.target.value })} /></Field>
        <Field label="Nền tảng Affiliate"><Select value={form.network} onChange={(e) => set({ network: e.target.value })} options={Object.entries(meta?.networks ?? {})} /></Field>
        <Field label="Danh mục"><Input list="categories" value={form.category} onChange={(e) => set({ category: e.target.value })} /></Field>
        <datalist id="categories">{meta?.categories.map((c) => <option key={c} value={c} />)}</datalist>
        <Field label="Mã sản phẩm" hint="Giúp khớp với báo cáo"><Input value={form.external_id} onChange={(e) => set({ external_id: e.target.value })} /></Field>
        <Field label="Giá (₫)"><Input type="number" min={0} value={form.price_vnd ?? ''} onChange={(e) => set({ price_vnd: number(e.target.value) })} /></Field>
        <Field label="Ngày xem giá" hint="Thiếu ngày này, AI không được nhắc tới giá"><Input type="date" value={form.price_checked_at ? toWall(form.price_checked_at, zone).slice(0, 10) : ''} onChange={(e) => set({ price_checked_at: e.target.value ? wallToIso(`${e.target.value}T12:00`, zone) : null })} /></Field>
        <Field label="Hoa hồng (%)"><Input type="number" min={0} max={100} step={0.1} value={form.commission_rate ?? ''} onChange={(e) => set({ commission_rate: number(e.target.value) })} /></Field>
        <Field label="Nguồn tỷ lệ hoa hồng" hint="Ví dụ: trang Affiliate, ngày 01/01"><Input maxLength={300} value={form.commission_source} onChange={(e) => set({ commission_source: e.target.value })} /></Field>
        <Field label="Mô tả" className="sm:col-span-2" hint="AI chỉ được dùng thông tin ở đây, nên hãy ghi đúng thực tế"><Textarea rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Lợi ích chính" className="sm:col-span-2"><Textarea value={form.benefits} onChange={(e) => set({ benefits: e.target.value })} /></Field>
        <Field label="Điểm bán hàng"><Textarea rows={3} value={form.selling_points} onChange={(e) => set({ selling_points: e.target.value })} /></Field>
        <Field label="Thông tin đã kiểm chứng" hint="Kèm nguồn: nhãn sản phẩm, trang hãng, bạn tự đo"><Textarea rows={3} value={form.verified_claims} onChange={(e) => set({ verified_claims: e.target.value })} /></Field>
        <Field label="Đối tượng"><Input value={form.target_audience} onChange={(e) => set({ target_audience: e.target.value })} /></Field>
        <Field label="Thị trường"><Select value={form.market} onChange={(e) => set({ market: e.target.value as Product['market'] })} options={[['', 'Chưa chọn'], ['vn', 'Việt Nam'], ['global', 'Quốc tế']]} /></Field>
        <AssetPicker label="Ảnh sản phẩm" kind="image" assets={assets} value={form.image_asset_id ? String(form.image_asset_id) : ''} onChange={(id) => set({ image_asset_id: Number(id) || null })} />
        <Field label="Ghi chú riêng" className="sm:col-span-2"><Textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <Checkbox label="Đang dùng" hint="Bỏ chọn để ẩn khỏi danh sách chọn trong Studio" checked={form.is_active} onChange={(is_active) => set({ is_active })} />
        {draft.id && <ProductUses id={draft.id} />}
      </div>
    </Dialog>
  )
}

interface Uses { videos: { id: number; name: string }[]; campaigns: { id: string; name: string }[]; ideas: { id: number; title: string }[] }

/** Where the product is already used. */
function ProductUses({ id }: { id: number }) {
  const data = useQuery({ queryKey: ['products', 'uses', id], queryFn: () => api.get<Uses>(`/affiliate/products/${id}/links`) }).data
  if (!data || !(data.videos.length || data.campaigns.length || data.ideas.length)) return null
  return (
    <dl className="space-y-2 border-t pt-4 text-support sm:col-span-2">
      {data.videos.length > 0 && <div><dt className="text-muted">Video</dt><dd className="flex flex-wrap gap-x-3">{data.videos.map((v) => <Link key={v.id} to={`/studio/${v.id}`} className="text-accent-soft hover:underline">{v.name}</Link>)}</dd></div>}
      {data.campaigns.length > 0 && <div><dt className="text-muted">Chiến dịch</dt><dd>{data.campaigns.map((c) => c.name).join(', ')}</dd></div>}
      {data.ideas.length > 0 && <div><dt className="text-muted">Ý tưởng</dt><dd>{data.ideas.map((i) => i.title).join(', ')}</dd></div>}
    </dl>
  )
}

function LinkDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items
  const detail = useQuery({ queryKey: ['products', 'detail', product.id], queryFn: () => api.get<{ videos: { id: number; name: string }[] }>(`/affiliate/products/${product.id}`) }).data
  const linked = detail?.videos.map((v) => v.id) ?? []
  const [chosen, setChosen] = useState<number[]>([])
  const save = useAction(
    async () => {
      for (const id of chosen) {
        const content = await api.post<{ id: number; product_ids: number[] }>(`/videos/${id}/content`)
        await api.patch(`/content/${content.id}`, { product_ids: [...content.product_ids, product.id] })
      }
    },
    { success: `Đã gắn vào ${chosen.length} video.`, refresh: ['products', 'content', 'videos'], onDone: onClose },
  )
  return (
    <Dialog open onClose={onClose} title="Gắn vào video" description={product.name} footer={<Button variant="primary" disabled={!chosen.length} loading={save.isPending} onClick={() => save.mutate(undefined)}>Gắn vào {chosen.length} video</Button>}>
      {!videos || !detail ? <RowsSkeleton rows={3} /> : videos.length ? (
        <div className="space-y-4">
          <Notice>Nội dung đã duyệt cần duyệt lại sau khi gắn sản phẩm. Chọn nơi đặt link trong Studio, thẻ Affiliate.</Notice>
          <div className="space-y-2.5">{videos.map((v) => <Checkbox key={v.id} label={v.name} hint={linked.includes(v.id) ? 'Đã gắn' : undefined} disabled={linked.includes(v.id)} checked={linked.includes(v.id) || chosen.includes(v.id)} onChange={(on) => setChosen(on ? [...chosen, v.id] : chosen.filter((x) => x !== v.id))} />)}</div>
        </div>
      ) : <EmptyState icon={Package} title="Thư viện chưa có video" />}
    </Dialog>
  )
}
