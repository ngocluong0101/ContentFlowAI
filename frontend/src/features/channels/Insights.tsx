/** Page insights as Meta returns them, day by day. Missing numbers keep their reason. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChartNoAxesColumn, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Chart } from '@/components/Chart'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Chip } from '@/components/ui/form'
import { shortDay, usePeriod } from '@/features/channels/Period'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatDuration, formatNumber } from '@/lib/format'
import type { Account } from '@/types'
import type { PageInsights } from '@/types/centers'

const show = (id: string) => (value: number) => (id === 'video_view_time' ? formatDuration(value / 1000) : formatNumber(value))

export function Insights({ account }: { account: Account }) {
  const { at } = useZone()
  const client = useQueryClient()
  const { range, valid, picker } = usePeriod()
  const [chosen, setChosen] = useState('views')
  const key = ['page-insights', account.id, range]
  const query = useQuery({ queryKey: key, queryFn: () => api.get<PageInsights>(`/channels/${account.id}/insights`, range), enabled: valid, staleTime: 600_000, retry: false })
  const refresh = useAction(() => api.get<PageInsights>(`/channels/${account.id}/insights`, { ...range, refresh: true }), { onDone: (data) => client.setQueryData(key, data) })
  const metrics = Object.entries(query.data?.metrics ?? {})
  const metric = query.data?.metrics[chosen]
  const label = metric?.label.replace(' (mili giây)', '') ?? ''
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">{picker}<Button className="ml-auto" icon={RefreshCw} loading={refresh.isPending} disabled={!valid} onClick={() => refresh.mutate(undefined)}>Lấy số mới</Button></div>
      {query.error ? <Panel><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Panel> : !query.data ? <Panel><RowsSkeleton /></Panel> : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Chỉ số">{metrics.map(([id, m]) => <Chip key={id} on={id === chosen} onClick={() => setChosen(id)}>{m.label.replace(' (mili giây)', '')}{!m.days.length && ' (chưa có)'}</Chip>)}</div>
          <Panel title={label} note={`Nguồn: ${query.data.source}, lấy lúc ${at(query.data.fetched_at)}`}>
            {metric?.days.length ? <Chart kind="line" axis="Ngày" name={label} format={show(chosen)} items={metric.days.map((d) => ({ key: d.date, label: shortDay(d.date), value: d.value }))} /> : <EmptyState icon={ChartNoAxesColumn} title="Meta chưa cho số liệu này">{metric?.reason}</EmptyState>}
          </Panel>
          {Boolean(metric?.days.length) && <Panel title="Số liệu từng ngày" flush><div className="max-h-96 overflow-y-auto"><Table head={<><Th>Ngày</Th><Th right>{label}</Th></>}>{[...metric!.days].reverse().map((d) => <tr key={d.date}><Td>{d.date.split('-').reverse().join('/')}</Td><Td right>{show(chosen)(d.value)}</Td></tr>)}</Table></div></Panel>}
        </>
      )}
      <Notice>Meta không tính tương tác trên Reels vào số liệu của Page, và không gộp người xem nhiều ngày thành một số. <Link to="/analytics" className="text-accent-soft hover:underline">Xem số liệu từng Reels</Link></Notice>
    </>
  )
}
