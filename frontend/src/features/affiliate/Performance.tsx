/** Imported affiliate reports and what they add up to. Nothing here is estimated. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banknote, ChartNoAxesColumn, Download, FileSpreadsheet, FileUp, MousePointerClick, Percent, ShoppingCart, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Chart } from '@/components/Chart'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Metric, Notice, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Field, Input, Segmented, Select } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { useAffiliateMeta } from '@/features/affiliate/ImportTable'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatNumber, formatPercent, formatVnd } from '@/lib/format'
import { addDays, wallToIso } from '@/lib/time'
import { cn, downloadCsv } from '@/lib/utils'
import type { AffiliateAnalytics, AffiliateReport, ImportTarget } from '@/types'

export function Reports({ onImport }: { onImport: (target: ImportTarget) => void }) {
  const { at } = useZone()
  const meta = useAffiliateMeta()
  const confirm = useConfirm()
  const { data } = useQuery({ queryKey: ['reports'], queryFn: () => api.get<AffiliateReport[]>('/affiliate/reports') })
  const remove = useAction((id: number) => api.delete(`/affiliate/reports/${id}`), { success: 'Đã xóa báo cáo.', refresh: ['reports', 'affiliate-analytics'] })
  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2"><Button variant="primary" icon={FileUp} onClick={() => onImport('orders')}>Nhập báo cáo đơn hàng</Button><Button icon={FileUp} onClick={() => onImport('clicks')}>Nhập báo cáo lượt nhấp</Button></div>
      {!data ? <RowsSkeleton rows={2} /> : data.length ? (
        <ul className="divide-y rounded-lg border">
          {data.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3"><FileSpreadsheet size={18} className="shrink-0 text-muted" />
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.filename}</p><p className="text-xs text-muted">{r.kind === 'orders' ? 'Đơn hàng' : 'Lượt nhấp'}, {meta?.networks[r.network] ?? r.network}, {r.row_count} dòng{r.skipped > 0 && `, bỏ qua ${r.skipped}`}, nhập lúc {at(r.created_at)}</p></div>
              <IconButton label="Xóa báo cáo" icon={Trash2} onClick={() => void confirm({ title: 'Xóa báo cáo này?', body: `Các dòng đến từ ${r.filename} sẽ không còn trong phần Hiệu quả.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(r.id))} />
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={FileUp} title="Chưa nhập báo cáo nào">Tải báo cáo từ trang Affiliate chính thức rồi nhập vào đây. Nhập lại cùng đơn hàng sẽ cập nhật trạng thái, không cộng trùng.</EmptyState>}
    </div>
  )
}

const ORDER_STATUS: Record<string, string> = { completed: 'Hoàn tất', pending: 'Đang chờ', cancelled: 'Đã hủy', unknown: 'Chưa rõ trạng thái' }

const GROUPS = { by_product: 'Sản phẩm', by_sub_id: 'Sub ID', by_day: 'Ngày' }

/** `subId` narrows the numbers to one campaign. */
export function Performance({ subId, compact, onImport }: { subId?: string; compact?: boolean; onImport: () => void }) {
  const { zone, at } = useZone()
  const meta = useAffiliateMeta()
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [network, setNetwork] = useState('')
  const [by, setBy] = useState<'by_product' | 'by_sub_id' | 'by_day'>('by_product')
  const filters = { since: since && wallToIso(`${since}T00:00`, zone), until: until && wallToIso(addDays(`${until}T00:00`, 1), zone), network, sub_id: subId }
  const { data, error, refetch } = useQuery({ queryKey: ['affiliate-analytics', filters], queryFn: () => api.get<AffiliateAnalytics>('/affiliate/analytics', filters), placeholderData: keepPreviousData })
  const filtered = Boolean(since || until || network || subId)
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!data) return <RowsSkeleton />
  if (!data.has_data && !filtered) return <EmptyState icon={ChartNoAxesColumn} title="Chưa có số liệu" action={<Button icon={FileUp} onClick={onImport}>Nhập báo cáo</Button>}>Lượt nhấp, đơn hàng và hoa hồng chỉ hiện khi bạn nhập báo cáo thật từ trang Affiliate. Ứng dụng không ước tính doanh thu.</EmptyState>
  const rows = data[by]
  const earned = rows.filter((r) => r.commission_completed)
  const valid = (data.by_status.completed?.orders ?? 0) + (data.by_status.pending?.orders ?? 0)
  const exportCsv = () =>
    downloadCsv(`affiliate-${by.replace('by_', '').replace('_', '-')}.csv`, [
      [GROUPS[by], 'Lượt nhấp', 'Đơn, trừ đơn hủy', 'Tỷ lệ chuyển đổi', 'Hoa hồng hoàn tất', 'Hoa hồng đang chờ'],
      ...rows.map((r) => [r.name, r.clicks, r.orders, r.conversion_rate, r.commission_completed, r.commission_pending]),
    ])
  return (
    <div className={cn('space-y-5', !compact && 'p-5')}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Từ ngày" className="w-40"><Input type="date" value={since} max={until || undefined} onChange={(e) => setSince(e.target.value)} /></Field>
        <Field label="Đến ngày" className="w-40"><Input type="date" value={until} min={since || undefined} onChange={(e) => setUntil(e.target.value)} /></Field>
        <Field label="Nền tảng" className="w-44"><Select value={network} onChange={(e) => setNetwork(e.target.value)} options={[['', 'Mọi nền tảng'], ...Object.entries(meta?.networks ?? {})]} /></Field>
        {data.last_import && <p className="ml-auto pb-2 text-support text-muted">Báo cáo mới nhất nhập lúc {at(data.last_import)}</p>}
      </div>
      {!data.has_data ? <EmptyState icon={ChartNoAxesColumn} title="Không có dòng nào khớp">{subId && `Chưa có dòng báo cáo nào mang Sub ID “${subId}”.`}</EmptyState> : (
        <>
          {filtered && data.undated_rows > 0 && <Notice tone="warn">{data.undated_rows} dòng không có thời gian nên không nằm trong kết quả lọc theo ngày.</Notice>}
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
            <Metric label="Hoa hồng hoàn tất" icon={Banknote} tone="good" value={formatVnd(data.by_status.completed?.commission)} note={data.by_status.pending?.commission ? `Đang chờ ${formatVnd(data.by_status.pending.commission)}` : 'Theo báo cáo, chưa phải số đã nhận'} />
            <Metric label="Lượt nhấp" icon={MousePointerClick} value={formatNumber(data.clicks)} note={data.clicks === null ? 'Chưa nhập báo cáo lượt nhấp' : undefined} />
            <Metric label="Đơn hợp lệ" icon={ShoppingCart} value={data.orders === null ? '—' : formatNumber(valid)} note={data.orders === null ? 'Chưa nhập báo cáo đơn hàng' : `Hoàn tất và đang chờ, trên ${formatNumber(data.orders)} đơn`} />
            <Metric label="Tỷ lệ chuyển đổi" icon={Percent} value={formatPercent(data.conversion_rate)} note={data.conversion_note} />
          </div>
          <section className="overflow-hidden rounded-xl border">
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
              <h3 className="mr-auto font-semibold">Hiệu quả {GROUPS[by].toLowerCase()}</h3>
              <Segmented label="Nhóm theo" value={by} onChange={setBy} options={[{ value: 'by_product', label: 'Sản phẩm' }, { value: 'by_sub_id', label: 'Sub ID' }, { value: 'by_day', label: 'Ngày' }]} />
              <Button size="sm" variant="ghost" icon={Download} disabled={!rows.length} onClick={exportCsv}>Xuất CSV</Button>
            </div>
            {earned.length > 0 && <div className="border-b p-4"><p className="mb-3 text-support text-muted">Hoa hồng đơn hoàn tất</p><Chart name="Hoa hồng đơn hoàn tất" kind={by === 'by_day' ? 'columns' : 'rows'} items={(by === 'by_day' ? earned.slice(-60) : earned.slice(0, 10)).map((r) => ({ key: r.name, label: r.name, value: r.commission_completed!, detail: `${formatNumber(r.orders)} đơn` }))} format={formatVnd} /></div>}
            <Table head={<><Th>{GROUPS[by]}</Th><Th right>Lượt nhấp</Th><Th right>Đơn, trừ đơn hủy</Th><Th right>Chuyển đổi</Th><Th right>Hoa hồng hoàn tất</Th><Th right>Hoa hồng đang chờ</Th></>}>
              {rows.map((r) => <tr key={r.name}><Td className="min-w-48">{r.name}</Td><Td right>{formatNumber(r.clicks)}</Td><Td right>{formatNumber(r.orders)}</Td><Td right>{formatPercent(r.conversion_rate)}</Td><Td right>{formatVnd(r.commission_completed)}</Td><Td right>{formatVnd(r.commission_pending)}</Td></tr>)}
            </Table>
          </section>
          {Boolean(data.orders) && (
            <section className="overflow-hidden rounded-xl border">
              <h3 className="border-b px-4 py-3 font-semibold">Theo trạng thái đơn</h3>
              <Table head={<><Th>Trạng thái</Th><Th right>Đơn</Th><Th right>Giá trị đơn</Th><Th right>Hoa hồng</Th><Th>Cách ghi trong báo cáo</Th></>}>
                {Object.entries(data.by_status).filter(([, v]) => v.orders > 0).map(([s, v]) => <tr key={s}><Td>{ORDER_STATUS[s] ?? s}</Td><Td right>{formatNumber(v.orders)}</Td><Td right>{formatVnd(v.order_value)}</Td><Td right>{formatVnd(v.commission)}</Td><Td className="text-muted">{v.wording.join(', ')}</Td></tr>)}
              </Table>
            </section>
          )}
          {!compact && <p className="text-support text-muted">Báo cáo Affiliate không cho biết đơn đến từ video nào. Đặt Sub ID riêng cho từng video hoặc chiến dịch khi tạo link rồi xem theo Sub ID.</p>}
        </>
      )}
    </div>
  )
}
