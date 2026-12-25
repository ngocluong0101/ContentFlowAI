/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChartNoAxesColumn, CheckCheck, Copy, ExternalLink, FileUp, MoreVertical, Package, Pencil, Plus, Tags, Trash2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Chart } from '@/components/Chart'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Pager, Panel, RowsSkeleton, StatusBadge, Table, Tabs, Td, Th } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, Dialog, useConfirm } from '@/components/ui/overlay'
import { ImportTable, useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { JobDialog } from '@/features/jobs/dialogs'
import { AssetPicker } from '@/features/studio/ProcessPanel'
import { useAction, useDebounced, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatNumber, formatPercent, formatVnd } from '@/lib/format'
import { addDays, wallToIso } from '@/lib/time'
import { cn, copyText } from '@/lib/utils'
import type { AffiliateAnalytics, AffiliateReport, Asset, ImportTarget, ManualTask, Paged, Product, Video } from '@/types'

export default function AffiliatePage() {
  const [tab, setTab] = useState('products')
  const [importing, setImporting] = useState<ImportTarget | null>(null)
  const tasks = useQuery({ queryKey: ['manual-tasks', false], queryFn: () => api.get<ManualTask[]>('/affiliate/manual-tasks'), refetchInterval: 30_000 }).data
  return (
    <>
      <PageHeader title="Affiliate Manager" note="Quản lý sản phẩm và liên kết của bạn. Affiliate Link luôn được giữ nguyên từng ký tự." />
      <Panel flush>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'products', label: 'Sản phẩm', content: <Products onImport={() => setImporting('products')} /> },
            { id: 'manual', label: 'Việc làm tay', badge: tasks?.length, content: <ManualTasks /> },
            { id: 'reports', label: 'Báo cáo', content: <Reports onImport={setImporting} /> },
            { id: 'analytics', label: 'Phân tích', content: <Analytics onImport={() => setTab('reports')} /> },
          ]}
        />
      </Panel>
      {importing && <ImportTable target={importing} onClose={() => setImporting(null)} />}
    </>
  )
}

function ProductImage({ product, className }: { product: Product; className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded bg-raised', className)}>
      {product.image_asset_id ? <img src={`/api/assets/${product.image_asset_id}/file`} alt="" className="h-full w-full object-cover" /> : <Package size={18} className="text-muted" />}
    </span>
  )
}

const empty = { name: '', category: '', network: 'shopee', external_id: '', price_vnd: null, commission_rate: null, description: '', benefits: '', target_audience: '', image_url: '', image_asset_id: null, product_url: '', affiliate_url: '', notes: '', is_active: true }
type ProductDraft = Omit<Product, 'id' | 'video_count'> & { id?: number }

function Products({ onImport }: { onImport: () => void }) {
  const meta = useAffiliateMeta()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [network, setNetwork] = useState('')
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [linking, setLinking] = useState<Product | null>(null)
  const term = useDebounced(search)
  const confirm = useConfirm()
  const query = useQuery({ queryKey: ['products', term, category, network, page], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { search: term, category, network, page }), placeholderData: keepPreviousData })
  const remove = useAction((id: number) => api.delete(`/affiliate/products/${id}`), { success: 'Đã xóa sản phẩm.', refresh: ['products', 'affiliate-meta', 'content', 'jobs'] })
  const filtered = Boolean(term || category || network)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <SearchInput label="Tìm sản phẩm" className="w-60" value={search} onChange={(v) => (setSearch(v), setPage(1))} />
        {Boolean(meta?.categories.length) && <Select aria-label="Danh mục" className="w-44" value={category} onChange={(e) => (setCategory(e.target.value), setPage(1))} options={[['', 'Mọi danh mục'], ...meta!.categories.map((c) => [c, c] as [string, string])]} />}
        <Select aria-label="Mạng Affiliate" className="w-40" value={network} onChange={(e) => (setNetwork(e.target.value), setPage(1))} options={[['', 'Mọi mạng'], ...Object.entries(meta?.networks ?? {})]} />
        <div className="ml-auto flex gap-2"><Button icon={FileUp} onClick={onImport}>Nhập từ tệp</Button><Button variant="primary" icon={Plus} onClick={() => setDraft(empty)}>Thêm sản phẩm</Button></div>
      </div>
      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !query.data ? <RowsSkeleton /> : query.data.items.length ? (
        <Table head={<><Th>Sản phẩm</Th><Th>Mạng</Th><Th right>Giá</Th><Th right>Hoa hồng</Th><Th>Affiliate Link</Th><Th right>Video</Th><Th /></>}>
          {query.data.items.map((p) => (
            <tr key={p.id} className="hover:bg-raised/50">
              <Td className="min-w-60"><button type="button" className="flex items-center gap-3 text-left" onClick={() => setDraft(p)}><ProductImage product={p} className="h-10 w-10" /><span><span className="line-clamp-2 font-medium hover:underline">{p.name}</span><span className="text-xs text-muted">{[p.category, !p.is_active && 'Ngừng dùng'].filter(Boolean).join(', ')}</span></span></button></Td>
              <Td className="whitespace-nowrap text-muted">{meta?.networks[p.network] ?? p.network}</Td>
              <Td right className="whitespace-nowrap">{formatVnd(p.price_vnd)}</Td>
              <Td right>{p.commission_rate == null ? '—' : `${p.commission_rate.toLocaleString('vi-VN')}%`}</Td>
              <Td>{p.affiliate_url ? <span className="flex items-center gap-1"><span className="max-w-44 truncate text-xs text-muted">{p.affiliate_url}</span><IconButton label="Sao chép Affiliate Link" icon={Copy} onClick={() => void copyText(p.affiliate_url).then(() => toast.success('Đã sao chép Affiliate Link.'))} /></span> : <span className="text-xs text-warn">Chưa có</span>}</Td>
              <Td right>{p.video_count}</Td>
              <Td className="py-1.5"><ActionMenu trigger={<IconButton label={`Thao tác với ${p.name}`} icon={MoreVertical} />} items={[
                { label: 'Sửa', icon: Pencil, onSelect: () => setDraft(p) },
                { label: 'Gắn vào video', icon: Tags, onSelect: () => setLinking(p) },
                Boolean(p.product_url) && { label: 'Mở trang sản phẩm', icon: ExternalLink, onSelect: () => window.open(p.product_url, '_blank', 'noreferrer') },
                { label: 'Xóa', icon: Trash2, danger: true, onSelect: () => void confirm({ title: 'Xóa sản phẩm này?', body: `${p.name}.${p.video_count ? ` Sản phẩm được gỡ khỏi ${p.video_count} video; nội dung đã duyệt có sản phẩm này cần duyệt lại.` : ''} Số liệu báo cáo vẫn được giữ.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(p.id)) },
              ]} /></Td>
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState icon={Package} title={filtered ? 'Không có sản phẩm nào khớp' : 'Chưa có sản phẩm'}>{!filtered && 'Thêm từng sản phẩm hoặc nhập danh sách từ CSV, Excel, JSON.'}</EmptyState>
      )}
      {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
      {draft && <ProductDialog draft={draft} onClose={() => setDraft(null)} />}
      {linking && <LinkDialog product={linking} onClose={() => setLinking(null)} />}
    </>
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
  const number = (text: string) => (text === '' ? null : Number(text))
  return (
    <Dialog open onClose={onClose} size="lg" title={draft.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'} footer={<Button variant="primary" loading={save.isPending} disabled={!form.name.trim()} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên sản phẩm" className="sm:col-span-2"><Input value={form.name} maxLength={500} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Affiliate Link" className="sm:col-span-2" hint="Dán đúng link bạn tạo trên trang Affiliate. Ứng dụng không rút gọn và không sửa tham số theo dõi."><Input spellCheck={false} value={form.affiliate_url} onChange={(e) => set({ affiliate_url: e.target.value })} /></Field>
        <Field label="Link sản phẩm"><Input spellCheck={false} value={form.product_url} onChange={(e) => set({ product_url: e.target.value })} /></Field>
        <Field label="Mạng Affiliate"><Select value={form.network} onChange={(e) => set({ network: e.target.value })} options={Object.entries(meta?.networks ?? {})} /></Field>
        <Field label="Danh mục"><Input list="categories" value={form.category} onChange={(e) => set({ category: e.target.value })} /></Field>
        <datalist id="categories">{meta?.categories.map((c) => <option key={c} value={c} />)}</datalist>
        <Field label="Mã sản phẩm" hint="Giúp khớp với báo cáo"><Input value={form.external_id} onChange={(e) => set({ external_id: e.target.value })} /></Field>
        <Field label="Giá (₫)"><Input type="number" min={0} value={form.price_vnd ?? ''} onChange={(e) => set({ price_vnd: number(e.target.value) })} /></Field>
        <Field label="Hoa hồng (%)"><Input type="number" min={0} max={100} step={0.1} value={form.commission_rate ?? ''} onChange={(e) => set({ commission_rate: number(e.target.value) })} /></Field>
        <Field label="Mô tả" className="sm:col-span-2" hint="AI chỉ được dùng thông tin ở đây, nên hãy ghi đúng thực tế"><Textarea rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Lợi ích chính" className="sm:col-span-2"><Textarea value={form.benefits} onChange={(e) => set({ benefits: e.target.value })} /></Field>
        <Field label="Đối tượng"><Input value={form.target_audience} onChange={(e) => set({ target_audience: e.target.value })} /></Field>
        <AssetPicker label="Ảnh sản phẩm" imagesOnly assets={assets} value={form.image_asset_id ? String(form.image_asset_id) : ''} onChange={(id) => set({ image_asset_id: Number(id) || null })} />
        <Field label="Ghi chú riêng" className="sm:col-span-2"><Textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <Checkbox label="Đang dùng" hint="Bỏ chọn để ẩn khỏi danh sách chọn trong Studio" checked={form.is_active} onChange={(is_active) => set({ is_active })} />
      </div>
    </Dialog>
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
          <Notice>Nội dung đã duyệt cần duyệt lại sau khi gắn sản phẩm. Chọn nơi đặt link trong Studio, thẻ Sản phẩm.</Notice>
          <div className="space-y-2.5">{videos.map((v) => <Checkbox key={v.id} label={v.name} hint={linked.includes(v.id) ? 'Đã gắn' : undefined} disabled={linked.includes(v.id)} checked={linked.includes(v.id) || chosen.includes(v.id)} onChange={(on) => setChosen(on ? [...chosen, v.id] : chosen.filter((x) => x !== v.id))} />)}</div>
        </div>
      ) : <EmptyState icon={Package} title="Thư viện chưa có video" />}
    </Dialog>
  )
}

function ManualTasks() {
  const { at } = useZone()
  const [done, setDone] = useState(false)
  const [job, setJob] = useState<number | null>(null)
  const { data } = useQuery({ queryKey: ['manual-tasks', done], queryFn: () => api.get<ManualTask[]>('/affiliate/manual-tasks', { done }) })
  const mark = useAction(({ id, value }: { id: number; value: boolean }) => api.post(`/jobs/${id}/manual`, { done: value }), { success: 'Đã cập nhật.', refresh: ['manual-tasks', 'jobs'] })
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-muted">API chính thức cho Reels không có tham số gắn sản phẩm hay bật nhãn Hợp tác trả phí. Làm các bước này trên Facebook rồi đánh dấu xong.</p>
        <Select aria-label="Lọc" className="w-36" value={done ? '1' : ''} onChange={(e) => setDone(Boolean(e.target.value))} options={[['', 'Cần làm'], ['1', 'Đã xong']]} />
      </div>
      {!data ? <RowsSkeleton rows={2} /> : data.length ? (
        <ul className="divide-y rounded-md border">
          {data.map((task) => (
            <li key={task.job.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-medium">{task.job.title || 'Chưa có tiêu đề'}</p><p className="text-xs text-muted">{task.job.page_name}, {at(task.job.published_at)}</p></div>
                <div className="flex gap-2">
                  {task.job.permalink && <Button asChild size="sm"><a href={task.job.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Mở bài</a></Button>}
                  {task.job.manual_status && <Button size="sm" variant={done ? 'secondary' : 'primary'} icon={done ? Undo2 : CheckCheck} onClick={() => mark.mutate({ id: task.job.id, value: !done })}>{done ? 'Chưa xong' : 'Đã làm xong'}</Button>}
                </div>
              </div>
              <ol className="list-decimal space-y-2 pl-5">
                {task.needs_product_tag && <li>Gắn thẻ sản phẩm vào video:<ul className="mt-1 space-y-1">{task.products.map((p) => <li key={p.product_id} className="flex items-center gap-1 text-muted"><span className="truncate">{p.name}</span><IconButton label="Sao chép link" icon={Copy} onClick={() => void copyText(p.url).then(() => toast.success('Đã sao chép link.'))} /></li>)}</ul></li>}
                {task.needs_paid_partnership && <li>Bật nhãn Hợp tác trả phí trong phần chỉnh sửa bài.</li>}
                {['failed', 'unknown'].includes(task.job.comment_status) && <li>Bình luận Affiliate: <StatusBadge status={task.job.comment_status} className="mx-1" /><Button size="sm" className="ml-2" onClick={() => setJob(task.job.id)}>Xử lý</Button>{task.comment && <p className="mt-1 whitespace-pre-wrap text-xs text-muted [overflow-wrap:anywhere]">{task.comment}</p>}</li>}
              </ol>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={CheckCheck} title={done ? 'Chưa có việc nào hoàn tất' : 'Không còn việc nào'}>{!done && 'Bài đã đăng cần gắn sản phẩm bằng tay sẽ hiện ở đây.'}</EmptyState>}
      {job && <JobDialog jobId={job} onClose={() => setJob(null)} />}
    </div>
  )
}

function Reports({ onImport }: { onImport: (target: ImportTarget) => void }) {
  const { at } = useZone()
  const meta = useAffiliateMeta()
  const confirm = useConfirm()
  const { data } = useQuery({ queryKey: ['reports'], queryFn: () => api.get<AffiliateReport[]>('/affiliate/reports') })
  const remove = useAction((id: number) => api.delete(`/affiliate/reports/${id}`), { success: 'Đã xóa báo cáo.', refresh: ['reports', 'affiliate-analytics'] })
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2"><Button variant="primary" icon={FileUp} onClick={() => onImport('orders')}>Nhập báo cáo đơn hàng</Button><Button icon={FileUp} onClick={() => onImport('clicks')}>Nhập báo cáo lượt nhấp</Button></div>
      {!data ? <RowsSkeleton rows={2} /> : data.length ? (
        <ul className="divide-y rounded-md border">
          {data.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.filename}</p><p className="text-xs text-muted">{r.kind === 'orders' ? 'Đơn hàng' : 'Lượt nhấp'}, {meta?.networks[r.network] ?? r.network}, {r.row_count} dòng{r.skipped > 0 && `, bỏ qua ${r.skipped}`}, nhập lúc {at(r.created_at)}</p></div>
              <IconButton label="Xóa báo cáo" icon={Trash2} onClick={() => void confirm({ title: 'Xóa báo cáo này?', body: `Các dòng đến từ ${r.filename} sẽ không còn trong phần Phân tích.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(r.id))} />
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={FileUp} title="Chưa nhập báo cáo nào">Tải báo cáo từ trang Affiliate chính thức rồi nhập vào đây. Nhập lại cùng đơn hàng sẽ cập nhật trạng thái, không cộng trùng.</EmptyState>}
    </div>
  )
}

const ORDER_STATUS: Record<string, string> = { completed: 'Hoàn tất', pending: 'Đang chờ', cancelled: 'Đã hủy', unknown: 'Chưa rõ trạng thái' }

function Analytics({ onImport }: { onImport: () => void }) {
  const { zone, at } = useZone()
  const meta = useAffiliateMeta()
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [network, setNetwork] = useState('')
  const [by, setBy] = useState<'by_product' | 'by_sub_id' | 'by_day'>('by_product')
  const filters = { since: since && wallToIso(`${since}T00:00`, zone), until: until && wallToIso(addDays(`${until}T00:00`, 1), zone), network }
  const { data, error, refetch } = useQuery({ queryKey: ['affiliate-analytics', filters], queryFn: () => api.get<AffiliateAnalytics>('/affiliate/analytics', filters), placeholderData: keepPreviousData })
  const filtered = Boolean(since || until || network)
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!data) return <RowsSkeleton />
  if (!data.has_data && !filtered) return <EmptyState icon={ChartNoAxesColumn} title="Chưa có số liệu" action={<Button onClick={onImport}>Mở thẻ Báo cáo</Button>}>Lượt nhấp, đơn hàng và hoa hồng chỉ hiện khi bạn nhập báo cáo thật. Ứng dụng không ước tính doanh thu.</EmptyState>
  const rows = data[by]
  const earned = rows.filter((r) => r.commission_completed)
  const tiles: [string, string, string?][] = [
    ['Lượt nhấp', formatNumber(data.clicks), data.clicks === null ? 'Chưa nhập báo cáo lượt nhấp' : undefined],
    ['Đơn hàng', formatNumber(data.orders), data.orders === null ? 'Chưa nhập báo cáo đơn hàng' : 'Mọi trạng thái'],
    ['Tỷ lệ chuyển đổi', formatPercent(data.conversion_rate), data.conversion_note],
    ['Hoa hồng đơn hoàn tất', formatVnd(data.by_status.completed?.commission), 'Theo báo cáo; số thực nhận do mạng Affiliate quyết toán'],
  ]
  return (
    <div className="space-y-5 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Từ ngày" className="w-40"><Input type="date" value={since} onChange={(e) => setSince(e.target.value)} /></Field>
        <Field label="Đến ngày" className="w-40"><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <Field label="Mạng Affiliate" className="w-44"><Select value={network} onChange={(e) => setNetwork(e.target.value)} options={[['', 'Mọi mạng'], ...Object.entries(meta?.networks ?? {})]} /></Field>
        <p className="ml-auto text-xs text-muted">Báo cáo mới nhất nhập lúc {at(data.last_import)}</p>
      </div>
      {!data.has_data ? <EmptyState icon={ChartNoAxesColumn} title="Không có dòng nào trong khoảng này" /> : (
        <>
          {filtered && data.undated_rows > 0 && <Notice tone="warn">{data.undated_rows} dòng không có thời gian nên không nằm trong kết quả lọc theo ngày.</Notice>}
          <dl className="grid grid-cols-1 overflow-hidden rounded-lg border bg-line [gap:1px] sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map(([label, value, note]) => <div key={label} className="bg-panel p-4"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 text-2xl font-semibold">{value}</dd>{note && <p className="mt-1 text-xs leading-relaxed text-muted">{note}</p>}</div>)}
          </dl>
          {Boolean(data.orders) && (
            <Panel title="Theo trạng thái đơn" flush>
              <Table head={<><Th>Trạng thái</Th><Th right>Đơn</Th><Th right>Giá trị đơn</Th><Th right>Hoa hồng</Th><Th>Cách ghi trong báo cáo</Th></>}>
                {Object.entries(data.by_status).filter(([, v]) => v.orders > 0).map(([s, v]) => <tr key={s}><Td>{ORDER_STATUS[s] ?? s}</Td><Td right>{formatNumber(v.orders)}</Td><Td right>{formatVnd(v.order_value)}</Td><Td right>{formatVnd(v.commission)}</Td><Td className="text-muted">{v.wording.join(', ')}</Td></tr>)}
              </Table>
            </Panel>
          )}
          <Panel title="Chi tiết" actions={<Select aria-label="Nhóm theo" className="w-44" value={by} onChange={(e) => setBy(e.target.value as typeof by)} options={[['by_product', 'Theo sản phẩm'], ['by_sub_id', 'Theo Sub ID'], ['by_day', 'Theo ngày']]} />} flush>
            {earned.length > 0 && <div className="border-b p-4"><p className="mb-3 text-xs text-muted">Hoa hồng đơn hoàn tất</p><Chart name="Hoa hồng đơn hoàn tất" kind={by === 'by_day' ? 'columns' : 'rows'} items={(by === 'by_day' ? earned.slice(-60) : earned.slice(0, 12)).map((r) => ({ key: r.name, label: r.name, value: r.commission_completed!, detail: `${formatNumber(r.orders)} đơn` }))} format={formatVnd} /></div>}
            <Table head={<><Th>{{ by_product: 'Sản phẩm', by_sub_id: 'Sub ID', by_day: 'Ngày' }[by]}</Th><Th right>Lượt nhấp</Th><Th right>Đơn, trừ đơn hủy</Th><Th right>Chuyển đổi</Th><Th right>Hoa hồng hoàn tất</Th><Th right>Hoa hồng đang chờ</Th></>}>
              {rows.map((r) => <tr key={r.name}><Td>{r.name}</Td><Td right>{formatNumber(r.clicks)}</Td><Td right>{formatNumber(r.orders)}</Td><Td right>{formatPercent(r.conversion_rate)}</Td><Td right>{formatVnd(r.commission_completed)}</Td><Td right>{formatVnd(r.commission_pending)}</Td></tr>)}
            </Table>
          </Panel>
          <p className="text-xs text-muted">Số liệu lấy nguyên từ báo cáo bạn nhập. <Link to="/analytics" className="underline">Xem số liệu video trên Facebook</Link></p>
        </>
      )}
    </div>
  )
}
