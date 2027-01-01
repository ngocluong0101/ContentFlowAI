/** Real numbers from the platform. Every total says how many videos it covers. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ArrowUp, ChartNoAxesColumn, Clock, Download, Eye, Heart, MessageCircle, MonitorPlay, Percent, RefreshCw, Share2, Sparkles, Timer, Users, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Chart } from '@/components/Chart'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Panel, RowsSkeleton, Table, Td, Th, tints } from '@/components/ui/display'
import { Checkbox, Field, Input, Segmented, Select } from '@/components/ui/form'
import { Dialog, Tip } from '@/components/ui/overlay'
import { AiWorkbench } from '@/features/ai/AiWorkbench'
import { AccountFilter } from '@/features/jobs/dialogs'
import { useAccounts, useAction, useZone } from '@/hooks/data'
import { api, withQuery } from '@/lib/api'
import { CURRENCY_DECIMALS, formatDuration, formatMoney, formatNumber, formatPercent } from '@/lib/format'
import { addDays, toWall, wallToIso } from '@/lib/time'
import { cn, downloadUrl } from '@/lib/utils'
import { YouTubeAnalytics } from './YouTubeAnalytics'
import type { AffiliateAnalytics, AnalyticsData, AnalyticsRow, Platform } from '@/types'

const show = (metric: string, value: number) => (metric === 'engagement_rate' ? formatPercent(value) : metric.endsWith('_ms') ? formatDuration(value / 1000) : formatNumber(Math.round(value)))
/** Reach counts people, and rates and averages are not amounts, so these are averaged instead of added up. */
const AVERAGED = ['reach', 'avg_watch_time_ms', 'engagement_rate']
const ICONS: Record<string, LucideIcon> = { views: Eye, reach: Users, impressions: MonitorPlay, reactions: Heart, comments: MessageCircle, shares: Share2, watch_time_ms: Clock, avg_watch_time_ms: Timer, engagement_rate: Percent }
const RANGES = { '7': '7 ngày', '30': '30 ngày', '90': '90 ngày', all: 'Tất cả', custom: 'Tùy chọn' }
const COMPARE_LIMIT = 4
const shortDate = (date: string) => date.slice(5, 10).split('-').reverse().join('/')

interface SyncResult {
  updated: number
  total: number
  errors: string[]
  next_id: number | null
}
/** Walks through every post in batches, so that no request runs for minutes. */
async function syncAll(platform: string): Promise<SyncResult> {
  const all: SyncResult = { updated: 0, total: 0, errors: [], next_id: null }
  do {
    const batch = await api.post<SyncResult>(withQuery('/analytics/sync', { platform, before_id: all.next_id }))
    all.updated += batch.updated
    all.total += batch.total
    all.errors = [...new Set([...all.errors, ...batch.errors])].slice(0, 10)
    all.next_id = batch.next_id
  } while (all.next_id !== null)
  return all
}

export default function AnalyticsPage() {
  const { zone, at } = useZone()
  const [platform, setPlatform] = useState('facebook')
  const connected = useAccounts().data?.items.some((a) => a.platform === platform && a.status !== 'disconnected')
  const platforms = useQuery({ queryKey: ['platforms'], queryFn: () => api.get<Platform[]>('/platforms'), staleTime: Infinity }).data
  const [range, setRange] = useState<keyof typeof RANGES>('all')
  const [custom, setCustom] = useState({ since: '', until: '' })
  const [account, setAccount] = useState('')
  const [metric, setMetric] = useState('views')
  const [chosen, setChosen] = useState<number[]>([])
  const [assistant, setAssistant] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const today = toWall(new Date(), zone).slice(0, 10)
  const since = range === 'custom' ? custom.since : range === 'all' ? '' : addDays(`${today}T00:00`, 1 - Number(range)).slice(0, 10)
  const until = range === 'custom' ? custom.until : ''
  const period = { since: since && wallToIso(`${since}T00:00`, zone), until: until && wallToIso(addDays(`${until}T00:00`, 1), zone) }
  const filters = { platform, account_id: account, ...period }
  const { data, error, refetch } = useQuery({ queryKey: ['analytics', filters], queryFn: () => api.get<AnalyticsData>('/analytics', filters), placeholderData: (previous) => previous })
  const affiliate = useQuery({ queryKey: ['affiliate-analytics', period], queryFn: () => api.get<AffiliateAnalytics>('/affiliate/analytics', period) }).data
  const sync = useAction(syncAll, {
    success: (r) => (r.updated ? `Đã cập nhật số liệu của ${r.updated}/${r.total} video.` : undefined),
    refresh: ['analytics'],
    onDone: (r) => setProblems(r.errors),
  })
  const rows = data?.items ?? []
  const label = data?.metrics[metric] ?? ''
  const measured = rows.filter((r) => r.metrics[metric] != null).sort((a, b) => b.metrics[metric] - a.metrics[metric])
  const reasons = [...new Set(rows.map((r) => r.unavailable[metric]).filter(Boolean))]
  const any = rows.some((r) => Object.keys(r.metrics).length)
  const trend = data?.trend?.[metric] ?? []
  const compared = chosen.map((id) => rows.find((r) => r.history_id === id)).filter((r) => r !== undefined)
  const filtered = range !== 'all' || Boolean(account)
  return (
    <>
      <PageHeader
        title="Phân tích hiệu suất"
        actions={(connected || rows.length > 0) && (
          <>
            {platform === 'facebook' && <Button variant="ghost" icon={Sparkles} disabled={!any} onClick={() => setAssistant(true)}>Phân tích bằng AI</Button>}
            <Button variant="ghost" icon={Download} disabled={!rows.length} onClick={() => downloadUrl(withQuery('/api/analytics/export.csv', filters))}>Xuất CSV</Button>
            <Button variant="primary" icon={RefreshCw} disabled={!connected} loading={sync.isPending} onClick={() => sync.mutate(platform)}>Cập nhật số liệu</Button>
          </>
        )}
      />
      <div className="filter-bar" role="group" aria-label="Bộ lọc số liệu">
        <Segmented className="max-w-full overflow-x-auto" label="Video đăng trong" value={range} onChange={setRange} options={(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((value) => ({ value, label: RANGES[value] }))} />
        <Select aria-label="Nền tảng" className="w-48" value={platform} onChange={(e) => (setPlatform(e.target.value), setAccount(''), setChosen([]), setProblems([]))} options={(platforms ?? []).map((p) => [p.id, p.available ? p.name : `${p.name} (chưa hỗ trợ)`, !p.available])} />
        <AccountFilter platform={platform} value={account} onChange={setAccount} />
        {range === 'custom' && (
          <>
            <Field label="Từ ngày" className="flex items-center gap-2 space-y-0"><Input type="date" className="w-40" value={custom.since} max={custom.until || undefined} onChange={(e) => setCustom({ ...custom, since: e.target.value })} /></Field>
            <Field label="Đến ngày" className="flex items-center gap-2 space-y-0"><Input type="date" className="w-40" value={custom.until} min={custom.since || undefined} onChange={(e) => setCustom({ ...custom, until: e.target.value })} /></Field>
          </>
        )}
      </div>
      {problems.length > 0 && <div className="mb-5"><Notice tone="warn" title="Một số video chưa cập nhật được">{problems.map((p) => <p key={p}>{p}</p>)}</Notice></div>}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? <RowsSkeleton /> : platform === 'youtube' ? <YouTubeAnalytics data={data} /> : (
        <div className="space-y-5">
          {!rows.length ? (
            <Panel>
              <EmptyState
                icon={ChartNoAxesColumn}
                title={filtered ? 'Không có video nào đăng trong khoảng này' : 'Chưa có video nào được đăng'}
                action={filtered ? <Button onClick={() => (setRange('all'), setAccount(''))}>Xem tất cả</Button> : !connected && <Button asChild><Link to="/accounts?connect=1">Kết nối Page</Link></Button>}
              >
                {!filtered && 'Số liệu xuất hiện sau khi bạn đăng video qua ứng dụng và bấm Cập nhật số liệu.'}
              </EmptyState>
            </Panel>
          ) : (
            <>
              <div role="group" aria-label="Chọn chỉ số" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                {Object.entries(data.metrics).map(([key, name]) => <MetricCard key={key} id={key} name={name} rows={rows} on={metric === key} onClick={() => setMetric(key)} />)}
              </div>
              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Panel title={`${label} theo thời gian`} note="Tổng cộng dồn tại mỗi ngày bạn cập nhật số liệu">
                  {trend.length > 1 ? (
                    <Chart kind="line" name={`${label} theo thời gian`} axis="Ngày cập nhật" items={trend.map((p) => ({ key: p.date, label: shortDate(p.date), value: p.value }))} format={(v) => show(metric, v)} />
                  ) : (
                    <EmptyState icon={ChartNoAxesColumn} title={AVERAGED.includes(metric) ? 'Chỉ số này không cộng dồn được' : 'Chưa đủ dữ liệu để vẽ'}>{AVERAGED.includes(metric) ? 'Chọn lượt xem, bình luận hoặc một chỉ số đếm khác để xem theo thời gian.' : 'Cần số liệu của ít nhất hai ngày khác nhau.'}</EmptyState>
                  )}
                </Panel>
                <Panel title={`Video dẫn đầu về ${label.toLowerCase()}`} note={measured.length > 8 ? `8 trong ${measured.length} video có số liệu` : undefined}>
                  {measured.length ? <Chart name={label} items={measured.slice(0, 8).map((r) => ({ key: r.history_id, label: r.title || 'Không có tiêu đề', value: r.metrics[metric], detail: `${r.page_name}, ${at(r.published_at)}` }))} format={(v) => show(metric, v)} /> : (
                    <EmptyState icon={ChartNoAxesColumn} title="Facebook không trả về chỉ số này">{reasons.length ? reasons.join(' ') : 'Bấm Cập nhật số liệu để lấy từ Facebook.'}</EmptyState>
                  )}
                </Panel>
              </div>
              {compared.length > 0 && <Comparison rows={compared} metrics={data.metrics} onRemove={(id) => setChosen(chosen.filter((x) => x !== id))} onClear={() => setChosen([])} />}
              <Panel title="Từng video" note={`Chọn tối đa ${COMPARE_LIMIT} video để so sánh cạnh nhau`} flush>
                <Table head={<><Th /><Th>Video</Th><Th>Đăng lúc</Th>{Object.entries(data.metrics).map(([k, name]) => <Th key={k} right>{name}</Th>)}<Th>Cập nhật</Th></>}>
                  {rows.map((row) => {
                    const on = chosen.includes(row.history_id)
                    return (
                      <tr key={row.history_id} className={cn('transition-colors hover:bg-raised/40', on && 'bg-accent/5')}>
                        <Td className="w-8 pr-0"><Checkbox label={`So sánh ${row.title}`} hideLabel checked={on} disabled={!on && chosen.length >= COMPARE_LIMIT} onChange={(next) => setChosen(next ? [...chosen, row.history_id] : chosen.filter((id) => id !== row.history_id))} /></Td>
                        <Td className="min-w-60">
                          <span className="flex items-center gap-3">
                            <VideoThumb id={row.video_id} fit="cover" className="h-11 w-8" />
                            <span className="min-w-0">
                              {row.permalink ? <a href={row.permalink} target="_blank" rel="noreferrer" className="line-clamp-2 font-medium hover:text-accent-soft">{row.title || 'Không có tiêu đề'}</a> : <span className="line-clamp-2 font-medium">{row.title || 'Không có tiêu đề'}</span>}
                              <span className="flex items-center gap-1.5 text-xs text-muted"><PlatformIcon platform={row.platform ?? 'facebook'} /> {row.page_name}</span>
                            </span>
                          </span>
                        </Td>
                        <Td className="whitespace-nowrap tabular-nums text-muted">{at(row.published_at)}</Td>
                        {Object.keys(data.metrics).map((key) => <Td key={key} right className="whitespace-nowrap"><Value row={row} metric={key} /></Td>)}
                        <Td className="whitespace-nowrap tabular-nums text-muted">{row.fetched_at ? at(row.fetched_at) : 'Chưa cập nhật'}</Td>
                      </tr>
                    )
                  })}
                </Table>
              </Panel>
            </>
          )}
          <Panel title="Hiệu quả Affiliate" note="Theo báo cáo bạn nhập, cùng khoảng thời gian" actions={<Button asChild size="sm" variant="ghost"><Link to="/affiliate?tab=performance">Xem chi tiết</Link></Button>}>
            {affiliate?.has_data ? (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
                {[
                  ['Lượt nhấp', formatNumber(affiliate.clicks)],
                  ['Đơn hàng', formatNumber(affiliate.orders)],
                  ['Tỷ lệ chuyển đổi', formatPercent(affiliate.conversion_rate)],
                  ['Hoa hồng đã xác nhận', formatMoney(affiliate.by_status.completed?.commission, affiliate.currency, CURRENCY_DECIMALS[affiliate.currency] ?? 0)],
                ].map(([name, value]) => <div key={name}><dt className="text-support text-muted">{name}</dt><dd className="mt-1 text-section font-semibold tabular-nums">{value}</dd></div>)}
              </dl>
            ) : (
              <p className="text-muted">Chưa có dòng báo cáo nào trong khoảng này. <Link to="/affiliate?tab=reports" className="text-accent-soft hover:underline">Nhập báo cáo</Link></p>
            )}
          </Panel>
        </div>
      )}
      {assistant && (
        <Dialog open onClose={() => setAssistant(false)} size="xl" title="Phân tích bằng AI" description="AI chỉ nhận bảng số liệu thật đã lưu trên máy. Hãy kiểm tra lại nhận định trước khi dùng.">
          <AiWorkbench videoId={null} content={null} category="performance" />
        </Dialog>
      )}
    </>
  )
}

function MetricCard({ id, name, rows, on, onClick }: { id: string; name: string; rows: AnalyticsRow[]; on: boolean; onClick: () => void }) {
  const values = rows.map((r) => r.metrics[id]).filter((v) => v != null)
  const Icon = ICONS[id] ?? ChartNoAxesColumn
  const sum = values.reduce((a, b) => a + b, 0)
  const mean = AVERAGED.includes(id)
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn('workspace-panel min-w-0 rounded-xl border bg-panel p-4 text-left shadow-card transition-colors hover:border-accent-soft/60 hover:bg-raised/60', on && 'border-accent-soft bg-accent/10 ring-1 ring-accent-soft/40 hover:bg-accent/10')}>
      <span className="flex items-center justify-between gap-2 text-support font-medium text-muted"><span className="truncate" title={name}>{name}</span><span aria-hidden className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', tints[values.length ? 'accent' : 'neutral'])}><Icon size={14} /></span></span>
      <span className="mt-1.5 block truncate text-metric font-semibold tabular-nums">{values.length ? show(id, mean ? sum / values.length : sum) : '—'}</span>
      <span className="mt-0.5 block text-xs text-muted">{values.length ? `${mean ? 'Trung bình' : 'Tổng'} của ${values.length}/${rows.length} video` : 'Không khả dụng'}</span>
    </button>
  )
}

function Value({ row, metric }: { row: AnalyticsRow; metric: string }) {
  if (row.metrics[metric] != null) return <>{show(metric, row.metrics[metric])}</>
  return (
    <Tip text={row.unavailable[metric] || 'Chưa cập nhật số liệu cho video này.'}>
      <span tabIndex={0} className="text-xs text-muted underline decoration-dotted underline-offset-4">Không khả dụng</span>
    </Tip>
  )
}

const AGES = [['24h', '24 giờ'], ['72h', '72 giờ'], ['7d', '7 ngày']] as const

function Comparison({ rows, metrics, onRemove, onClear }: { rows: AnalyticsRow[]; metrics: Record<string, string>; onRemove: (id: number) => void; onClear: () => void }) {
  return (
    <Panel title="So sánh nội dung" note={rows.length === 1 ? 'Chọn thêm video trong bảng bên dưới' : 'Số cao nhất mỗi hàng được in đậm'} actions={<Button size="sm" variant="ghost" onClick={onClear}>Bỏ chọn hết</Button>} flush>
      <Table
        head={
          <>
            <Th>Chỉ số</Th>
            {rows.map((r) => (
              <Th key={r.history_id} right>
                <span className="ml-auto flex max-w-56 items-center justify-end gap-2 whitespace-normal font-medium text-ink">
                  <span className="line-clamp-2 text-right">{r.title || 'Không có tiêu đề'}</span>
                  <VideoThumb id={r.video_id} fit="cover" className="h-10 w-7" />
                  <IconButton label={`Bỏ ${r.title} khỏi so sánh`} icon={X} onClick={() => onRemove(r.history_id)} />
                </span>
              </Th>
            ))}
          </>
        }
      >
        {AGES.filter(([age]) => rows.some((r) => r.at_age[age]?.views != null)).map(([age, label]) => (
          <tr key={age}>
            <Td className="whitespace-nowrap text-muted">Lượt xem sau {label}</Td>
            {rows.map((r) => <Td key={r.history_id} right>{r.at_age[age]?.views != null ? show('views', r.at_age[age].views) : <Tip text="Không có lần lấy số liệu nào đúng mốc này."><span tabIndex={0} className="text-xs text-muted underline decoration-dotted underline-offset-4">Không khả dụng</span></Tip>}</Td>)}
          </tr>
        ))}
        {Object.entries(metrics).map(([key, name]) => {
          const best = Math.max(...rows.map((r) => r.metrics[key] ?? -Infinity))
          return (
            <tr key={key}>
              <Td className="whitespace-nowrap text-muted">{name}</Td>
              {rows.map((r) => <Td key={r.history_id} right className={cn(rows.length > 1 && r.metrics[key] === best && 'font-semibold')}>{rows.length > 1 && r.metrics[key] === best && <ArrowUp size={12} className="mr-1.5 inline text-good" aria-label="Cao nhất" />}<Value row={r} metric={key} /></Td>)}
            </tr>
          )
        })}
      </Table>
    </Panel>
  )
}
