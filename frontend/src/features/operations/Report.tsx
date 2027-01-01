/** The weekly report: counts of the user's own work, for any period up to three months. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { ErrorState, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select } from '@/components/ui/form'
import { dateText } from '@/features/research/shared'
import { useZone } from '@/hooks/data'
import { api, withQuery } from '@/lib/api'
import { formatMoney, formatNumber } from '@/lib/format'
import { PLATFORM_NAMES, statusInfo } from '@/lib/labels'
import { toWall } from '@/lib/time'
import { downloadUrl } from '@/lib/utils'
import type { WeeklyReport } from '@/types/operations'

const Group = ({ title, empty, rows }: { title: string; empty: string; rows: [string, ReactNode][] }) => (
  <section className="min-w-0">
    <h3 className="mb-1.5 font-semibold">{title}</h3>
    {rows.length ? <dl className="divide-y">{rows.map(([label, value], i) => <div key={i} className="flex items-baseline justify-between gap-4 py-1.5"><dt className="min-w-0 text-muted [overflow-wrap:anywhere]">{label}</dt><dd className="shrink-0 text-right font-medium tabular-nums">{value}</dd></div>)}</dl> : <p className="text-support text-muted">{empty}</p>}
  </section>
)

export function ReportView({ report: r }: { report: WeeklyReport }) {
  const { at } = useZone()
  const money = r.affiliate
  const posted = r.posts.reduce((sum, p) => sum + p.count, 0)
  return (
    <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
      <Group title={`Đã đăng ${formatNumber(posted)} bài`} empty="Không có bài nào trong kỳ này." rows={r.posts.map((p) => [`${[PLATFORM_NAMES[p.platform], p.account].filter(Boolean).join(': ')}${p.source === 'manual' ? ' (đăng tay)' : ''}`, formatNumber(p.count)])} />
      <Group title="Bài có vấn đề" empty="Không có." rows={Object.entries(r.problems).map(([s, n]) => [statusInfo(s).label, formatNumber(n)])} />
      <Group title="Xử lý video" empty="Không có tác vụ nào." rows={[['Video nhập mới', formatNumber(r.imported)], ...r.tasks.map((t): [string, ReactNode] => [t.label, `${formatNumber(t.succeeded)} xong${t.failed ? `, ${formatNumber(t.failed)} lỗi` : ''}${t.minutes ? `, ${formatNumber(t.minutes)} phút` : ''}`])]} />
      <Group title="Ý tưởng hiện có" empty="Chưa có ý tưởng nào." rows={r.ideas.map((i) => [i.label, formatNumber(i.count)])} />
      <section className="min-w-0 sm:col-span-2">
        <Group title={`Hoa hồng Affiliate${money.has_data ? ` (${money.currency})` : ''}`} empty="Không có đơn nào trong kỳ này theo các báo cáo đã nhập." rows={money.has_data ? Object.values(money.statuses).filter((s) => s.orders).map((s) => [`${s.label}, ${formatNumber(s.orders)} đơn`, formatMoney(s.commission, money.currency, money.decimals)]) : []} />
        <p className="mt-2 text-xs text-muted">{money.last_import ? `Báo cáo nhập gần nhất: ${at(money.last_import)}.` : 'Chưa nhập báo cáo nào.'}{money.currencies.length > 1 && ` Có ${money.currencies.length} loại tiền, chỉ hiện ${money.currency}. Xem đủ ở trang Doanh thu.`}</p>
      </section>
    </div>
  )
}

export function Report() {
  const { zone } = useZone()
  const today = toWall(new Date(), zone).slice(0, 10)
  const [until, setUntil] = useState('')
  const [days, setDays] = useState('7')
  const query = useQuery({ queryKey: ['report', until, days], queryFn: () => api.get<WeeklyReport>('/operations/report', { until, days }), placeholderData: (previous) => previous })
  return (
    <div className="p-5">
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <Field label="Khoảng thời gian" className="w-36"><Select value={days} onChange={(e) => setDays(e.target.value)} options={[['1', '1 ngày'], ['7', '7 ngày'], ['30', '30 ngày'], ['90', '90 ngày']]} /></Field>
        <Field label="Đến hết ngày" className="w-44"><Input type="date" max={today} value={until || today} onChange={(e) => setUntil(e.target.value)} /></Field>
        {query.data && <p className="pb-2 text-support text-muted">{dateText(query.data.since)} đến {dateText(query.data.until)}</p>}
        <Button className="ml-auto" icon={Download} onClick={() => downloadUrl(withQuery('/api/operations/report.csv', { until, days }))}>Xuất CSV</Button>
      </div>
      {query.error && !query.data ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !query.data ? <RowsSkeleton /> : <ReportView report={query.data} />}
    </div>
  )
}
