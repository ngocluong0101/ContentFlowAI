/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ChartNoAxesColumn, Download, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Chart } from '@/components/Chart'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Field, Input, Select } from '@/components/ui/form'
import { Dialog, Tip } from '@/components/ui/overlay'
import { AiWorkbench } from '@/features/ai/AiWorkbench'
import { AccountFilter } from '@/features/jobs/dialogs'
import { useAccounts, useAction, useZone } from '@/hooks/data'
import { api, withQuery } from '@/lib/api'
import { formatDuration, formatNumber, formatPercent } from '@/lib/format'
import { addDays, wallToIso } from '@/lib/time'
import { downloadUrl } from '@/lib/utils'
import type { AnalyticsRow } from '@/types'

const show = (metric: string, value: number) => (metric === 'engagement_rate' ? formatPercent(value) : metric.endsWith('_ms') ? formatDuration(value / 1000) : formatNumber(value))

export default function AnalyticsPage() {
  const { zone, at } = useZone()
  const connected = useAccounts().data?.items.some((a) => a.status !== 'disconnected')
  const [account, setAccount] = useState('')
  const [since, setSince] = useState('')
  const [until, setUntil] = useState('')
  const [metric, setMetric] = useState('views')
  const [assistant, setAssistant] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const filters = { account_id: account, since: since && wallToIso(`${since}T00:00`, zone), until: until && wallToIso(addDays(`${until}T00:00`, 1), zone) }
  const { data, error, refetch } = useQuery({ queryKey: ['analytics', filters], queryFn: () => api.get<{ metrics: Record<string, string>; items: AnalyticsRow[] }>('/analytics', filters) })
  const sync = useAction(() => api.post<{ updated: number; total: number; errors: string[] }>('/analytics/sync'), {
    success: (r) => (r.updated ? `Đã cập nhật số liệu của ${r.updated}/${r.total} video.` : undefined),
    refresh: ['analytics'],
    onDone: (r) => setProblems(r.errors),
  })
  const rows = data?.items ?? []
  const measured = rows.filter((r) => r.metrics[metric] != null).sort((a, b) => b.metrics[metric] - a.metrics[metric])
  const reasons = [...new Set(rows.map((r) => r.unavailable[metric]).filter(Boolean))]
  const any = rows.some((r) => Object.keys(r.metrics).length)
  return (
    <>
      <PageHeader
        title="Phân tích hiệu suất"
        note="Số liệu lấy từ Facebook tại thời điểm cập nhật. Số nào Facebook không trả về sẽ ghi rõ lý do."
        actions={
          <>
            <Button disabled={!any} onClick={() => setAssistant(true)}>Phân tích bằng AI</Button>
            <Button icon={Download} disabled={!rows.length} onClick={() => downloadUrl(withQuery('/api/analytics/export.csv', filters))}>Xuất CSV</Button>
            <Button variant="primary" icon={RefreshCw} disabled={!connected || !rows.length} loading={sync.isPending} onClick={() => sync.mutate(undefined)}>Cập nhật số liệu</Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <AccountFilter value={account} onChange={setAccount} />
        <Field label="Từ ngày" className="w-40"><Input type="date" value={since} max={until || undefined} onChange={(e) => setSince(e.target.value)} /></Field>
        <Field label="Đến ngày" className="w-40"><Input type="date" value={until} min={since || undefined} onChange={(e) => setUntil(e.target.value)} /></Field>
      </div>
      {problems.length > 0 && <div className="mb-4"><Notice tone="warn" title="Một số video chưa cập nhật được">{problems.map((p) => <p key={p}>{p}</p>)}</Notice></div>}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? <RowsSkeleton /> : !rows.length ? (
        <Panel>
          <EmptyState icon={ChartNoAxesColumn} title="Chưa có video nào được đăng" action={!connected && <Button asChild><Link to="/accounts">Kết nối Page</Link></Button>}>Số liệu xuất hiện sau khi bạn đăng video qua ứng dụng và bấm Cập nhật số liệu.</EmptyState>
        </Panel>
      ) : (
        <div className="space-y-5">
          <Panel title="So sánh video" actions={<Select aria-label="Chỉ số" className="w-56" value={metric} onChange={(e) => setMetric(e.target.value)} options={Object.entries(data.metrics)} />}>
            {measured.length ? <Chart name={data.metrics[metric]} items={measured.slice(0, 15).map((r) => ({ key: r.history_id, label: r.title || 'Không có tiêu đề', value: r.metrics[metric], detail: r.page_name }))} format={(v) => show(metric, v)} /> : (
              <EmptyState icon={ChartNoAxesColumn} title="Không khả dụng">{reasons.length ? reasons.join(' ') : 'Bấm Cập nhật số liệu để lấy từ Facebook.'}</EmptyState>
            )}
          </Panel>
          <Panel title="Bảng số liệu" flush>
            <Table head={<><Th>Video</Th><Th>Đăng lúc</Th>{Object.entries(data.metrics).map(([k, label]) => <Th key={k} right>{label}</Th>)}<Th>Cập nhật</Th></>}>
              {rows.map((row) => (
                <tr key={row.history_id}>
                  <Td className="min-w-52"><a href={row.permalink || undefined} target="_blank" rel="noreferrer" className="hover:underline">{row.title || 'Không có tiêu đề'}</a><span className="block text-xs text-muted">{row.page_name}</span></Td>
                  <Td className="whitespace-nowrap text-muted">{at(row.published_at)}</Td>
                  {Object.keys(data.metrics).map((key) => (
                    <Td key={key} right>
                      {row.metrics[key] != null ? show(key, row.metrics[key]) : (
                        <Tip text={row.unavailable[key] || 'Chưa cập nhật số liệu cho video này.'}><span tabIndex={0} className="whitespace-nowrap text-xs text-muted underline decoration-dotted underline-offset-4">Không khả dụng</span></Tip>
                      )}
                    </Td>
                  ))}
                  <Td className="whitespace-nowrap text-muted">{at(row.fetched_at)}</Td>
                </tr>
              ))}
            </Table>
          </Panel>
        </div>
      )}
      {assistant && (
        <Dialog open onClose={() => setAssistant(false)} size="lg" title="Phân tích bằng AI" description="AI chỉ nhận bảng số liệu thật đã lưu trên máy. Hãy kiểm tra lại nhận định trước khi dùng.">
          <AiWorkbench videoId={null} content={null} category="performance" />
        </Dialog>
      )}
    </>
  )
}
