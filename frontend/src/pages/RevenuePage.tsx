/** Revenue Center: commission from imported reports, credited to videos only by exact Sub ID. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { BadgeCheck, Banknote, ChartNoAxesColumn, CircleHelp, CircleX, Download, FileUp, Hourglass, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Chart } from '@/components/Chart'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Metric, Notice, PageHeader, Pager, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form'
import { Drawer } from '@/components/ui/overlay'
import { ImportTable, RECORD_STATUS, useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { AccountFilter } from '@/features/jobs/dialogs'
import { useAccounts, useAction, useSettings, useZone } from '@/hooks/data'
import { api, withQuery } from '@/lib/api'
import { CURRENCY_DECIMALS, formatMoney, formatNumber, formatPercent } from '@/lib/format'
import type { Tone } from '@/lib/labels'
import { addDays, toWall, wallToIso } from '@/lib/time'
import { downloadUrl } from '@/lib/utils'
import type { Attribution, Paged, Product, RecordStatus, Revenue, RevenueRow, RowHistory, TrackingLink, Video } from '@/types'

const GROUPS = { by_video: 'Video', by_product: 'Sản phẩm', by_campaign: 'Chiến dịch', by_page: 'Page', by_network: 'Nền tảng', by_day: 'Ngày' } as const
type Group = keyof typeof GROUPS
const DRILL: Partial<Record<Group, string>> = { by_video: 'video_id', by_product: 'product_id', by_campaign: 'campaign_id', by_page: 'account_id', by_network: 'network' }
const STATUS_TONE: Record<RecordStatus, Tone> = { pending: 'warn', completed: 'good', paid: 'accent', cancelled: 'neutral', unknown: 'bad' }
const STATE_TONE: Record<Attribution, Tone> = { matched: 'good', manual: 'accent', ambiguous: 'warn', unmatched: 'neutral', no_sub_id: 'neutral' }
const NEEDS_WORK: Attribution[] = ['ambiguous', 'unmatched', 'no_sub_id']
const PERIODS: [string, string][] = [['', 'Toàn bộ thời gian'], ['7', '7 ngày qua'], ['30', '30 ngày qua'], ['90', '90 ngày qua'], ['custom', 'Tự chọn']]

export default function RevenuePage() {
  const { zone, at } = useZone()
  const [params, setParams] = useSearchParams()
  const [importing, setImporting] = useState(false)
  const [by, setBy] = useState<Group>('by_video')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<RevenueRow | null>(null)
  const meta = useAffiliateMeta()
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const products = useQuery({ queryKey: ['products', 'picker', 'all'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { page_size: 200 }) }).data?.items ?? []
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []

  const get = (key: string) => params.get(key) ?? ''
  const set = (changes: Record<string, string>) => {
    setPage(1)
    setParams((p) => {
      for (const [key, value] of Object.entries(changes)) if (value) p.set(key, value)
      else p.delete(key)
      return p
    }, { replace: true })
  }
  const period = get('period')
  const today = toWall(new Date(), zone).slice(0, 10)
  const from = period === 'custom' ? get('since') : period ? addDays(`${today}T00:00`, 1 - Number(period)).slice(0, 10) : ''
  const to = period === 'custom' ? get('until') : ''
  const filters = {
    since: from && wallToIso(`${from}T00:00`, zone),
    until: to && wallToIso(addDays(`${to}T00:00`, 1), zone),
    ...Object.fromEntries(['network', 'currency', 'status', 'account_id', 'product_id', 'campaign_id', 'video_id'].map((key) => [key, get(key)])),
  }
  const { data, error, refetch } = useQuery({ queryKey: ['revenue', filters], queryFn: () => api.get<Revenue>('/affiliate/revenue', filters), placeholderData: keepPreviousData })
  const state = get('state')
  const rowFilters = { ...filters, currency: data?.currency, state }
  const rows = useQuery({ queryKey: ['revenue', 'rows', rowFilters, page], queryFn: () => api.get<Paged<RevenueRow>>('/affiliate/revenue/rows', { ...rowFilters, page }), enabled: Boolean(data?.has_data), placeholderData: keepPreviousData }).data
  const hasPages = Boolean(useAccounts().data?.items.length)
  const filtered = Object.entries(filters).some(([key, value]) => key !== 'currency' && value)

  const header = (
    <PageHeader
      title="Doanh thu"
      note={data?.last_import ? `Theo báo cáo Affiliate đã nhập, mới nhất lúc ${at(data.last_import)}` : 'Theo báo cáo Affiliate bạn nhập'}
      actions={
        <>
          {data?.has_data && <Button icon={Download} onClick={() => downloadUrl(withQuery('/api/affiliate/revenue/export', rowFilters))}>Xuất CSV</Button>}
          <Button variant="primary" icon={FileUp} onClick={() => setImporting(true)}>Nhập báo cáo</Button>
        </>
      }
    />
  )
  // The key keeps the open dialog, and its result, when the first import turns the empty page into the full one.
  const dialog = importing && <ImportTable key="import" target="orders" onClose={() => setImporting(false)} />
  if (error) return <>{header}<Panel><ErrorState error={error} onRetry={() => void refetch()} /></Panel></>
  if (!data) return <>{header}<Panel><RowsSkeleton /></Panel></>
  if (!data.has_data && !filtered)
    return <>{header}<Panel><EmptyState icon={ChartNoAxesColumn} title="Chưa có doanh thu để hiển thị">Nhập báo cáo đơn hàng tải từ trang Affiliate chính thức. Để biết đơn đến từ video nào, tạo link riêng cho từng video ở <Link to="/affiliate?tab=links" className="text-accent-soft hover:underline">Link theo dõi</Link>.</EmptyState></Panel>{dialog}</>

  const money = (value: number | null | undefined) => formatMoney(value, data.currency, data.decimals)
  const groups = data[by]
  const earning = groups.filter((r) => r.commission)
  const unresolved = NEEDS_WORK.reduce((sum, s) => sum + data.attribution[s].orders, 0)
  const status = (key: RecordStatus) => ({ value: money(data.statuses[key].orders === 0 ? 0 : data.statuses[key].commission), note: data.statuses[key].orders === null ? 'Chưa nhập báo cáo đơn hàng' : `${formatNumber(data.statuses[key].orders)} đơn` })
  return (
    <>
      {header}
      <div className="filter-bar mb-4 flex flex-wrap items-end gap-3 max-sm:grid max-sm:grid-cols-2 max-sm:[&>*]:w-full max-sm:[&_select]:w-full">
        <Field label="Thời gian" className="w-44"><Select value={period} onChange={(e) => set({ period: e.target.value })} options={PERIODS} /></Field>
        {period === 'custom' && <><Field label="Từ ngày" className="w-40"><Input type="date" value={from} max={to || undefined} onChange={(e) => set({ since: e.target.value })} /></Field><Field label="Đến ngày" className="w-40"><Input type="date" value={to} min={from || undefined} onChange={(e) => set({ until: e.target.value })} /></Field></>}
        <Field label="Nền tảng" className="w-40"><Select value={get('network')} onChange={(e) => set({ network: e.target.value })} options={[['', 'Mọi nền tảng'], ...Object.entries(meta?.networks ?? {})]} /></Field>
        <Field label="Trạng thái" className="w-44"><Select value={get('status')} onChange={(e) => set({ status: e.target.value })} options={[['', 'Mọi trạng thái'], ...Object.entries(RECORD_STATUS)]} /></Field>
        <Field label="Video" className="w-44"><Select value={get('video_id')} onChange={(e) => set({ video_id: e.target.value })} options={[['', 'Mọi video'], ...videos.map((v) => [v.id, v.name] as [number, string])]} /></Field>
        <Field label="Sản phẩm" className="w-44"><Select value={get('product_id')} onChange={(e) => set({ product_id: e.target.value })} options={[['', 'Mọi sản phẩm'], ...products.map((p) => [p.id, p.name] as [number, string])]} /></Field>
        {campaigns.length > 0 && <Field label="Chiến dịch" className="w-44"><Select value={get('campaign_id')} onChange={(e) => set({ campaign_id: e.target.value })} options={[['', 'Mọi chiến dịch'], ...campaigns.map((c) => [c.id, c.name] as [string, string])]} /></Field>}
        {hasPages && <Field label="Page" className="w-48"><AccountFilter value={get('account_id')} onChange={(v) => set({ account_id: v })} /></Field>}
        {data.currencies.length > 1 && <Field label="Loại tiền" className="w-28"><Select value={data.currency} onChange={(e) => set({ currency: e.target.value })} options={data.currencies.map((c) => [c, c] as [string, string])} /></Field>}
        {filtered && <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>Bỏ lọc</Button>}
      </div>
      {!data.has_data ? <Panel><EmptyState icon={ChartNoAxesColumn} title="Không có đơn nào khớp bộ lọc" /></Panel> : (
        <div className="space-y-5">
          {data.currencies.length > 1 && <Notice>Đang xem {data.currency}. Các loại tiền khác nhau không được cộng chung vì ứng dụng không có tỷ giá.</Notice>}
          {data.undated_orders > 0 && <Notice tone="warn">{data.undated_orders} đơn không có thời gian nên không hiện theo ngày và bị loại khi lọc theo thời gian.</Notice>}
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
            <Metric label="Đã thanh toán" icon={Banknote} tone="accent" {...status('paid')} />
            <Metric label="Đã xác nhận" icon={BadgeCheck} tone="good" {...status('completed')} />
            <Metric label="Chờ xác nhận" icon={Hourglass} tone="warn" {...status('pending')} />
            <Metric label="Đã hủy" icon={CircleX} {...status('cancelled')} />
            {Boolean(data.statuses.unknown.orders) && <Metric label="Chưa rõ trạng thái" icon={CircleHelp} tone="bad" {...status('unknown')} />}
            <Metric label="Đơn hợp lệ" icon={ShoppingCart} value={formatNumber(data.orders)} note={`Giá trị đơn ${money(data.order_value)}`} />
          </div>
          <Panel title="Hiệu suất">
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
              {([['conversion_rate', 'Tỷ lệ chuyển đổi', formatPercent], ['epc', 'Hoa hồng mỗi lượt nhấp', money], ['per_1000_views', 'Hoa hồng mỗi 1.000 lượt xem', money], ['ctr', 'CTR', formatPercent]] as const).map(([key, label, format]) => (
                <div key={key}><dt className="text-support text-muted">{label}</dt><dd className="mt-1 text-section font-semibold tabular-nums">{format(data.metrics[key].value)}</dd><dd className="mt-1 text-xs leading-relaxed text-muted">{data.metrics[key].note}</dd></div>
              ))}
            </dl>
          </Panel>
          <Panel
            flush
            title={`Theo ${GROUPS[by].toLowerCase()}`}
            actions={<Segmented className="max-w-full overflow-x-auto" label="Nhóm theo" value={by} onChange={setBy} options={(Object.keys(GROUPS) as Group[]).map((value) => ({ value, label: GROUPS[value] }))} />}
          >
            {!groups.length ? (
              <EmptyState icon={ChartNoAxesColumn} title={by === 'by_video' || by === 'by_page' ? 'Chưa quy nguồn được đơn nào' : 'Chưa có dữ liệu theo nhóm này'}>{(by === 'by_video' || by === 'by_page') && <>Đơn chỉ được tính cho video khi Sub ID trong báo cáo trùng với một <Link to="/affiliate?tab=links" className="text-accent-soft hover:underline">link theo dõi</Link>.</>}</EmptyState>
            ) : (
              <>
                {earning.length > 0 && <div className="border-b p-5"><p className="mb-3 text-support text-muted">Hoa hồng đã thanh toán, đã xác nhận và chờ xác nhận</p><Chart name="Hoa hồng hợp lệ" kind={by === 'by_day' ? 'columns' : 'rows'} items={(by === 'by_day' ? earning.slice(-60) : earning.slice(0, 10)).map((r) => ({ key: r.id, label: r.name, value: r.commission!, detail: `${formatNumber(r.orders)} đơn` }))} format={money} /></div>}
                <Table head={<><Th>{GROUPS[by]}</Th><Th right>Lượt nhấp</Th><Th right>Đơn hợp lệ</Th><Th right>Chuyển đổi</Th><Th right>Mỗi lượt nhấp</Th>{by === 'by_video' && <><Th right>Lượt xem</Th><Th right>Mỗi 1.000 lượt xem</Th></>}<Th right>Đã thanh toán</Th><Th right>Đã xác nhận</Th><Th right>Chờ xác nhận</Th></>}>
                  {groups.map((r) => {
                    const key = DRILL[by]
                    return (
                      <tr key={r.id}>
                        <Td className="min-w-48">{key ? <button type="button" className="text-left hover:text-accent-soft" onClick={() => set({ [key]: String(r.id) })}>{r.name}</button> : r.name}</Td>
                        <Td right>{formatNumber(r.clicks)}</Td><Td right>{formatNumber(r.orders)}</Td><Td right>{formatPercent(r.conversion_rate)}</Td><Td right>{money(r.epc)}</Td>
                        {by === 'by_video' && <><Td right>{formatNumber(r.views)}</Td><Td right>{money(r.per_1000_views)}</Td></>}
                        <Td right>{money(r.commission_paid)}</Td><Td right>{money(r.commission_completed)}</Td><Td right>{money(r.commission_pending)}</Td>
                      </tr>
                    )
                  })}
                </Table>
              </>
            )}
          </Panel>
          <Panel flush title="Từng dòng đơn hàng" note={unresolved > 0 ? `${formatNumber(unresolved)} đơn chưa biết đến từ video nào` : undefined} actions={<Select aria-label="Quy nguồn" className="w-56" value={state} onChange={(e) => set({ state: e.target.value })} options={[['', 'Mọi kiểu quy nguồn'], ...(Object.entries(data.attribution) as [Attribution, { label: string; orders: number }][]).map(([key, v]) => [key, `${v.label} (${v.orders})`] as [string, string])]} />}>
            {!rows ? <RowsSkeleton rows={4} /> : !rows.items.length ? <EmptyState icon={ShoppingCart} title="Không có dòng nào" /> : (
              <Table head={<><Th>Đơn</Th><Th>Sub ID</Th><Th>Trạng thái</Th><Th>Quy nguồn</Th><Th right>Hoa hồng</Th></>}>
                {rows.items.map((r) => (
                  <tr key={r.id}>
                    <Td className="min-w-56"><button type="button" className="text-left font-medium hover:text-accent-soft" onClick={() => setOpen(r)}>{r.order_id}</button><p className="text-xs text-muted">{r.occurred_at ? at(r.occurred_at) : 'Không có thời gian'}{r.product_name && `, ${r.product_name}`}</p></Td>
                    <Td className="max-w-48 truncate">{r.sub_id || '—'}</Td>
                    <Td><Badge tone={STATUS_TONE[r.status]}>{RECORD_STATUS[r.status]}</Badge></Td>
                    <Td className="min-w-40"><Badge tone={STATE_TONE[r.state]}>{r.state_label}</Badge>{r.video_name && <p className="mt-1 text-xs text-muted">{r.video_name}</p>}</Td>
                    <Td right>{formatMoney(r.commission, r.currency, CURRENCY_DECIMALS[r.currency] ?? 0)}</Td>
                  </tr>
                ))}
              </Table>
            )}
            {rows && <Pager page={page} pageSize={rows.page_size} total={rows.total} onChange={setPage} />}
          </Panel>
        </div>
      )}
      {open && <RowDrawer row={open} onClose={() => setOpen(null)} />}
      {dialog}
    </>
  )
}

/** Where a line came from, and a place to state its origin when the Sub ID cannot prove it. */
function RowDrawer({ row, onClose }: { row: RevenueRow; onClose: () => void }) {
  const { at } = useZone()
  const [link, setLink] = useState(row.state === 'manual' ? String(row.link_id) : '')
  const [note, setNote] = useState('')
  const history = useQuery({ queryKey: ['revenue', 'history', row.row_key], queryFn: () => api.get<RowHistory>(`/affiliate/revenue/rows/${row.row_key}`) }).data
  const links = useQuery({ queryKey: ['tracking-links', ''], queryFn: () => api.get<TrackingLink[]>('/affiliate/links') }).data ?? []
  const name = (l: TrackingLink) => `${l.video_name || l.label || l.product_name || l.url}${l.sub_id ? ` (${l.sub_id})` : ''}`
  const usable = links.filter((l) => l.network === row.network).sort((a, b) => Number(row.candidates.includes(b.id)) - Number(row.candidates.includes(a.id)))
  const decide = useAction((link_id: number | null) => api.post('/affiliate/revenue/attributions', { row_key: row.row_key, link_id, note }), { success: 'Đã lưu nguồn đơn hàng.', refresh: ['revenue'], onDone: onClose })
  const money = (value: number | null) => formatMoney(value, row.currency, CURRENCY_DECIMALS[row.currency] ?? 0)
  return (
    <Drawer open onClose={onClose} title={`Đơn ${row.order_id}`} description={row.product_name}>
      <div className="space-y-6">
        <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2">
          {([['Thời gian', at(row.occurred_at)], ['Giá trị đơn', money(row.order_value)], ['Hoa hồng', money(row.commission)], ['Trạng thái', `${RECORD_STATUS[row.status]}${row.status_text ? `, báo cáo ghi “${row.status_text}”` : ''}`], ['Sub ID', row.sub_id || 'Không có'], ['Quy nguồn', `${row.state_label}${row.video_name ? `: ${row.video_name}` : ''}`]] as const).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>)}
        </dl>
        {row.state !== 'matched' && (
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Xác định nguồn bằng tay</h3>
            {!usable.length ? <p className="text-muted">Chưa có link theo dõi nào của nền tảng này. <Link to="/affiliate?tab=links" className="text-accent-soft hover:underline">Thêm link</Link></p> : (
              <>
                <Field label="Đơn này đến từ link"><Select value={link} onChange={(e) => setLink(e.target.value)} options={[['', 'Chọn link'], ...usable.map((l) => [l.id, name(l)] as [number, string])]} /></Field>
                <Field label="Căn cứ" hint="Bắt buộc, để sau này kiểm tra lại"><Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" loading={decide.isPending} disabled={!link || !note.trim()} onClick={() => decide.mutate(Number(link))}>Lưu nguồn</Button>
                  {row.state === 'manual' && <Button onClick={() => decide.mutate(null)}>Bỏ xác định tay</Button>}
                </div>
              </>
            )}
          </section>
        )}
        <section className="border-t pt-5">
          <h3 className="mb-2 font-semibold">Các lần nhập có đơn này</h3>
          {!history ? <RowsSkeleton rows={2} /> : (
            <ul className="divide-y">
              {history.versions.map((v) => <li key={`${v.report_id}-${v.row_number}`} className="py-2.5"><p className="flex flex-wrap items-center gap-2"><span className="min-w-0 [overflow-wrap:anywhere]">{v.filename}</span>{v.is_current ? <Badge tone="accent">Đang dùng</Badge> : <Badge>{v.reverted ? 'Đã hoàn tác' : 'Bản cũ'}</Badge>}</p><p className="text-support text-muted">Dòng {v.row_number}, nhập lúc {at(v.imported_at)}: {RECORD_STATUS[v.status]}, {money(v.commission)}</p></li>)}
            </ul>
          )}
        </section>
        {Boolean(history?.decisions.length) && (
          <section className="border-t pt-5">
            <h3 className="mb-2 font-semibold">Các lần xác định tay</h3>
            <ul className="divide-y">{history!.decisions.map((d) => <li key={d.created_at} className="py-2.5"><p>{d.link_id === null ? 'Bỏ xác định tay' : name(links.find((l) => l.id === d.link_id) ?? ({ url: `Link ${d.link_id}` } as TrackingLink))}</p><p className="text-support text-muted">{at(d.created_at)}{d.note && `: ${d.note}`}</p></li>)}</ul>
          </section>
        )}
      </div>
    </Drawer>
  )
}
