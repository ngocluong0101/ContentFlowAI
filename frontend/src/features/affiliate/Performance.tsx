/** Imported affiliate reports and what they add up to. Nothing here is estimated. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banknote, ChartNoAxesColumn, Download, FileSpreadsheet, FileUp, MousePointerClick, Percent, RotateCcw, ShoppingCart, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Chart } from '@/components/Chart'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Metric, Notice, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Field, Input, Segmented, Select } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { RECORD_STATUS, useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { CURRENCY_DECIMALS, formatMoney, formatNumber, formatPercent } from '@/lib/format'
import { addDays, wallToIso } from '@/lib/time'
import { cn, downloadCsv } from '@/lib/utils'
import type { AffiliateAnalytics, AffiliateReport, ImportTarget, RecordStatus } from '@/types'

export function Reports({ onImport }: { onImport: (target: ImportTarget) => void }) {
  const { at } = useZone()
  const meta = useAffiliateMeta()
  const confirm = useConfirm()
  const { data } = useQuery({ queryKey: ['reports'], queryFn: () => api.get<AffiliateReport[]>('/affiliate/reports') })
  const change = useAction(({ id, path }: { id: number; path: 'revert' | 'restore' }) => api.post(`/affiliate/reports/${id}/${path}`), { success: 'Đã cập nhật số liệu.', refresh: ['reports', 'affiliate-analytics', 'revenue'] })
  const revert = async (r: AffiliateReport) => {
    const ok = await confirm({ title: 'Hoàn tác lần nhập này?', body: `${r.filename}. Các đơn có trong báo cáo trước đó trở về số liệu cũ. Bạn có thể khôi phục lại lần nhập này.`, action: 'Hoàn tác' })
    if (ok) change.mutate({ id: r.id, path: 'revert' })
  }
  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2"><Button variant="primary" icon={FileUp} onClick={() => onImport('orders')}>Nhập báo cáo đơn hàng</Button><Button icon={FileUp} onClick={() => onImport('clicks')}>Nhập báo cáo lượt nhấp</Button></div>
      {!data ? <RowsSkeleton rows={2} /> : data.length ? (
        <ul className="divide-y rounded-lg border">
          {data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <FileSpreadsheet size={18} className="mt-0.5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium"><span className="min-w-0 truncate">{r.filename}</span>{r.reverted_at && <Badge>Đã hoàn tác</Badge>}</p>
                <p className="text-xs text-muted">{r.kind === 'orders' ? `Đơn hàng, ${r.currency}` : 'Lượt nhấp'}, {meta?.networks[r.network] ?? r.network}, {r.row_count} dòng{!r.reverted_at && r.current_rows < r.row_count && `, ${r.current_rows} dòng đang dùng`}, nhập lúc {at(r.created_at)}</p>
                {r.rejected.length > 0 && (
                  <details className="mt-1 text-xs"><summary className="cursor-pointer text-warn">{r.skipped} dòng bị bỏ qua</summary><ul className="mt-1.5 max-h-48 space-y-1 overflow-y-auto text-muted">{r.rejected.map((x) => <li key={x.row}>Dòng {x.row}: {x.reason}</li>)}</ul></details>
                )}
              </div>
              {r.reverted_at ? <Button size="sm" icon={RotateCcw} onClick={() => change.mutate({ id: r.id, path: 'restore' })}>Khôi phục</Button> : <Button size="sm" variant="ghost" icon={Undo2} onClick={() => void revert(r)}>Hoàn tác</Button>}
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={FileUp} title="Chưa nhập báo cáo nào">Tải báo cáo từ trang Affiliate chính thức rồi nhập vào đây. Nhập lại cùng đơn hàng sẽ cập nhật trạng thái, không cộng trùng.</EmptyState>}
    </div>
  )
}

const GROUPS = { by_product: 'Sản phẩm', by_sub_id: 'Sub ID', by_day: 'Ngày' }

/** `subId` narrows the numbers to one campaign. */
export function Performance({ subId, compact, onImport }: { subId?: string; compact?: boolean; onImport: () => void }) {
  const { zone, at } = useZone()
  const meta = useAffiliateMeta()
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [network, setNetwork] = useState('')
  const [currency, setCurrency] = useState('')
  const [by, setBy] = useState<'by_product' | 'by_sub_id' | 'by_day'>('by_product')
  const filters = { since: since && wallToIso(`${since}T00:00`, zone), until: until && wallToIso(addDays(`${until}T00:00`, 1), zone), network, sub_id: subId, currency }
  const { data, error, refetch } = useQuery({ queryKey: ['affiliate-analytics', filters], queryFn: () => api.get<AffiliateAnalytics>('/affiliate/analytics', filters), placeholderData: keepPreviousData })
  const filtered = Boolean(since || until || network || subId)
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!data) return <RowsSkeleton />
  if (!data.has_data && !filtered) return <EmptyState icon={ChartNoAxesColumn} title="Chưa có số liệu" action={<Button icon={FileUp} onClick={onImport}>Nhập báo cáo</Button>}>Lượt nhấp, đơn hàng và hoa hồng chỉ hiện khi bạn nhập báo cáo thật từ trang Affiliate. Ứng dụng không ước tính doanh thu.</EmptyState>
  const money = (value: number | null | undefined) => formatMoney(value, data.currency, CURRENCY_DECIMALS[data.currency] ?? 0)
  const rows = data[by]
  const earned = rows.filter((r) => r.commission_completed)
  const valid = (['completed', 'pending', 'paid'] as const).reduce((sum, s) => sum + (data.by_status[s]?.orders ?? 0), 0)
  const exportCsv = () =>
    downloadCsv(`affiliate-${by.replace('by_', '').replace('_', '-')}.csv`, [
      [GROUPS[by], 'Lượt nhấp', 'Đơn hợp lệ', 'Tỷ lệ chuyển đổi', 'Loại tiền', 'Hoa hồng đã thanh toán', 'Hoa hồng đã xác nhận', 'Hoa hồng đang chờ'],
      ...rows.map((r) => [r.name, r.clicks, r.orders, r.conversion_rate, data.currency, ...[r.commission_paid, r.commission_completed, r.commission_pending].map((v) => (v === null ? null : v / 10 ** (CURRENCY_DECIMALS[data.currency] ?? 0)))]),
    ])
  return (
    <div className={cn('space-y-5', !compact && 'p-5')}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Từ ngày" className="w-40"><Input type="date" value={since} max={until || undefined} onChange={(e) => setSince(e.target.value)} /></Field>
        <Field label="Đến ngày" className="w-40"><Input type="date" value={until} min={since || undefined} onChange={(e) => setUntil(e.target.value)} /></Field>
        <Field label="Nền tảng" className="w-44"><Select value={network} onChange={(e) => setNetwork(e.target.value)} options={[['', 'Mọi nền tảng'], ...Object.entries(meta?.networks ?? {})]} /></Field>
        {data.currencies.length > 1 && <Field label="Loại tiền" className="w-28"><Select value={data.currency} onChange={(e) => setCurrency(e.target.value)} options={data.currencies.map((c) => [c, c] as [string, string])} /></Field>}
        {data.last_import && <p className="ml-auto pb-2 text-support text-muted">Báo cáo mới nhất nhập lúc {at(data.last_import)}</p>}
      </div>
      {!data.has_data ? <EmptyState icon={ChartNoAxesColumn} title="Không có dòng nào khớp">{subId && `Chưa có dòng báo cáo nào mang Sub ID “${subId}”.`}</EmptyState> : (
        <>
          {filtered && data.undated_rows > 0 && <Notice tone="warn">{data.undated_rows} dòng không có thời gian nên không nằm trong kết quả lọc theo ngày.</Notice>}
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
            <Metric label="Hoa hồng đã xác nhận" icon={Banknote} tone="good" value={money(data.by_status.completed?.commission)} note={data.by_status.pending?.commission ? `Đang chờ ${money(data.by_status.pending.commission)}` : 'Theo báo cáo, chưa phải số đã nhận'} />
            <Metric label="Lượt nhấp" icon={MousePointerClick} value={formatNumber(data.clicks)} note={data.clicks === null ? 'Chưa nhập báo cáo lượt nhấp' : undefined} />
            <Metric label="Đơn hợp lệ" icon={ShoppingCart} value={data.orders === null ? '—' : formatNumber(valid)} note={data.orders === null ? 'Chưa nhập báo cáo đơn hàng' : `Đã xác nhận, đã thanh toán và đang chờ, trên ${formatNumber(data.orders)} đơn`} />
            <Metric label="Tỷ lệ chuyển đổi" icon={Percent} value={formatPercent(data.conversion_rate)} note={data.conversion_note} />
          </div>
          <section className="overflow-hidden rounded-xl border">
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
              <h3 className="mr-auto font-semibold">Hiệu quả {GROUPS[by].toLowerCase()}</h3>
              <Segmented label="Nhóm theo" value={by} onChange={setBy} options={[{ value: 'by_product', label: 'Sản phẩm' }, { value: 'by_sub_id', label: 'Sub ID' }, { value: 'by_day', label: 'Ngày' }]} />
              <Button size="sm" variant="ghost" icon={Download} disabled={!rows.length} onClick={exportCsv}>Xuất CSV</Button>
            </div>
            {earned.length > 0 && <div className="border-b p-4"><p className="mb-3 text-support text-muted">Hoa hồng đã xác nhận</p><Chart name="Hoa hồng đã xác nhận" kind={by === 'by_day' ? 'columns' : 'rows'} items={(by === 'by_day' ? earned.slice(-60) : earned.slice(0, 10)).map((r) => ({ key: r.name, label: r.name, value: r.commission_completed!, detail: `${formatNumber(r.orders)} đơn` }))} format={money} /></div>}
            <Table head={<><Th>{GROUPS[by]}</Th><Th right>Lượt nhấp</Th><Th right>Đơn hợp lệ</Th><Th right>Chuyển đổi</Th><Th right>Đã thanh toán</Th><Th right>Đã xác nhận</Th><Th right>Đang chờ</Th></>}>
              {rows.map((r) => <tr key={r.name}><Td className="min-w-48">{r.name}</Td><Td right>{formatNumber(r.clicks)}</Td><Td right>{formatNumber(r.orders)}</Td><Td right>{formatPercent(r.conversion_rate)}</Td><Td right>{money(r.commission_paid)}</Td><Td right>{money(r.commission_completed)}</Td><Td right>{money(r.commission_pending)}</Td></tr>)}
            </Table>
          </section>
          {Boolean(data.orders) && (
            <section className="overflow-hidden rounded-xl border">
              <h3 className="border-b px-4 py-3 font-semibold">Theo trạng thái đơn</h3>
              <Table head={<><Th>Trạng thái</Th><Th right>Đơn</Th><Th right>Giá trị đơn</Th><Th right>Hoa hồng</Th><Th>Cách ghi trong báo cáo</Th></>}>
                {Object.entries(data.by_status).filter(([, v]) => v.orders > 0).map(([s, v]) => <tr key={s}><Td>{RECORD_STATUS[s as RecordStatus]}</Td><Td right>{formatNumber(v.orders)}</Td><Td right>{money(v.order_value)}</Td><Td right>{money(v.commission)}</Td><Td className="text-muted">{v.wording.join(', ')}</Td></tr>)}
              </Table>
            </section>
          )}
          {!compact && <p className="text-support text-muted">Muốn biết đơn đến từ video nào, tạo link riêng ở thẻ Link theo dõi rồi xem trang <Link to="/revenue" className="text-accent-soft hover:underline">Doanh thu</Link>.</p>}
        </>
      )}
    </div>
  )
}
