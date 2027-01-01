/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import {
  Archive,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  Captions,
  ChartNoAxesColumn,
  CircleAlert,
  CircleCheck,
  CircleX,
  Cog,
  Eye,
  FilePenLine,
  Film,
  LoaderCircle,
  MoreHorizontal,
  Package,
  PlugZap,
  Send,
  TriangleAlert,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SystemHealth } from '@/components/SystemHealth'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Metric, PageHeader, Panel, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { ActionMenu } from '@/components/ui/overlay'
import { Onboarding } from '@/features/dashboard/Onboarding'
import { Pipeline } from '@/features/dashboard/Pipeline'
import { useJobActions } from '@/features/jobs/useJobActions'
import { WorkList } from '@/features/operations/WorkList'
import { useQuick } from '@/features/quick/QuickActions'
import { useDashboard, useZone } from '@/hooks/data'
import { useWorkbench } from '@/hooks/system'
import { api } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import type { Tone } from '@/lib/labels'
import { fromNow } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { AnalyticsData, Dashboard, Facets, LogItem } from '@/types'

export default function DashboardPage() {
  const { data, error, refetch } = useDashboard()
  const facets = useQuery({ queryKey: ['facets'], queryFn: () => api.get<Facets>('/videos/facets'), refetchInterval: 15_000 }).data
  const { zone } = useZone()
  const quick = useQuick()
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />

  // Colour appears only where a number asks for action.
  const stats: [string, number | undefined, string, LucideIcon, Tone][] = [
    ['Tổng video', data?.videos, '/library', Film, 'accent'],
    ['Đang xử lý', data?.processing, '/library?status=processing', LoaderCircle, data?.processing ? 'info' : 'neutral'],
    ['Chờ duyệt', data?.awaiting_approval, '/library?status=awaiting_approval', Eye, data?.awaiting_approval ? 'warn' : 'neutral'],
    ['Đã lên lịch', data?.scheduled, '/queue?status=scheduled,remote_scheduled', CalendarClock, data?.scheduled ? 'accent' : 'neutral'],
    ['Đã xuất bản', data?.published, '/history', CircleCheck, data?.published ? 'good' : 'neutral'],
    ['Thất bại', data?.failed, '/queue?status=failed', CircleX, data?.failed ? 'bad' : 'neutral'],
    ['Cần xử lý', data?.attention, '/queue?status=needs_review,missed', TriangleAlert, data?.attention ? 'warn' : 'neutral'],
  ]
  const actions: [string, LucideIcon, string | (() => void)][] = [
    ['Nhập video', Upload, '/library?import=1'],
    ['Viết caption', FilePenLine, () => quick.openStudio('Viết caption', 'prompt')],
    ['Tạo phụ đề', Captions, () => quick.openStudio('Tạo phụ đề', 'subtitles')],
    ['Tạo lịch đăng', CalendarPlus, () => quick.schedule()],
    ['Thêm sản phẩm', Package, '/affiliate?new=1'],
    ['Kết nối Page', PlugZap, '/accounts?connect=1'],
  ]
  const today = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  return (
    <>
      <PageHeader
        title="Tổng quan"
        note={<span className="inline-block first-letter:uppercase">{today}</span>}
        actions={data?.videos ? (
          <>
            <Button asChild><Link to="/library?import=1"><Upload size={15} /> Nhập video</Link></Button>
            <Button icon={FilePenLine} onClick={() => quick.openStudio('Tạo nội dung', 'content')}>Tạo nội dung</Button>
            <Button variant="primary" icon={CalendarPlus} onClick={() => quick.schedule()}>Lên lịch đăng</Button>
          </>
        ) : undefined}
      />
      {data && facets && <Onboarding data={data} statuses={facets.statuses} />}
      <div className="metrics mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-line shadow-card md:grid-cols-12 xl:grid-cols-7">
        {stats.map(([label, value, to, icon, tone], index) => (
          <Metric key={label} label={label} value={formatNumber(value)} loading={value === undefined} to={to} icon={icon} tone={tone} className={cn('last:col-span-2 xl:col-span-1 xl:last:col-span-1', index < 4 ? 'md:col-span-3' : 'md:col-span-4 md:last:col-span-4')} />
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Today />
          <Panel title="Quy trình xuất bản" flush>
            <Pipeline statuses={facets?.statuses} />
          </Panel>
          <Upcoming data={data} />
          <TopVideos />
          <Activity items={data?.activity} />
        </div>
        <div className="min-w-0 space-y-5">
        <Panel title="Tác vụ nhanh" flush>
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-b-xl bg-line sm:grid-cols-3 xl:grid-cols-2">
            {actions.map(([label, Icon, target]) => {
              const body = (
                <>
                  <Icon size={17} strokeWidth={1.8} className="shrink-0 text-accent-soft" />
                  <span className="min-w-0 flex-1 text-support font-medium leading-snug">{label}</span>
                </>
              )
              const style = 'flex h-full min-h-14 w-full items-center gap-2 bg-panel px-4 py-3 text-left transition-colors hover:bg-raised hover:text-accent-soft focus-visible:ring-inset'
              return <li key={label}>{typeof target === 'string' ? <Link to={target} className={style}>{body}</Link> : <button type="button" onClick={target} className={style}>{body}</button>}</li>
            })}
          </ul>
        </Panel>
        <Panel title="Trạng thái hệ thống" flush className="overflow-hidden"><SystemHealth /></Panel>
        </div>
      </div>
    </>
  )
}

const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="flex min-h-8 items-center gap-1 rounded text-support font-medium text-accent-soft hover:underline">
    {children} <ArrowRight size={14} />
  </Link>
)

function Today() {
  const { data, error, refetch } = useWorkbench()
  const [all, setAll] = useState(false)
  // Older work stays one click away, so the list says what matters today.
  const first = data?.items.filter((i) => i.level !== 'info') ?? []
  const shown = all ? data?.items ?? [] : first
  const rest = (data?.items.length ?? 0) - first.length
  return (
    <Panel title="Việc cần làm hôm nay" flush className="overflow-hidden" actions={rest > 0 && <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Thu gọn' : `Thêm ${rest} việc không gấp`}</Button>}>
      {error && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? <RowsSkeleton rows={3} /> : shown.length ? <WorkList items={shown} /> : <p className="flex items-center gap-2 px-5 py-4 text-muted"><CircleCheck size={17} className="text-good" /> Không có việc gấp nào.</p>}
    </Panel>
  )
}

function Upcoming({ data }: { data: Dashboard | undefined }) {
  const { at } = useZone()
  const navigate = useNavigate()
  const quick = useQuick()
  const { menu } = useJobActions((id) => void navigate(`/queue?status=all&job=${id}`))
  return (
    <Panel title="Bài đăng sắp tới" flush actions={<More to="/calendar">Mở lịch</More>}>
      {!data ? (
        <RowsSkeleton rows={3} />
      ) : data.upcoming.length ? (
        <ul className="divide-y">
          {data.upcoming.map((job) => (
            <li key={job.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3 pl-4 pr-3 sm:flex max-sm:[&>button]:col-start-3 max-sm:[&>button]:row-start-1">
              <VideoThumb id={job.video_id} fit="cover" className="h-14 w-10" />
              <div className="min-w-0 flex-1">
                <Link to={`/queue?status=all&job=${job.id}`} className="block truncate font-medium hover:underline">{job.title || 'Chưa có tiêu đề'}</Link>
                <p className="mt-0.5 truncate text-support text-muted">{job.page_name}</p>
              </div>
              <StatusBadge status={job.status} className="hidden md:inline-flex" />
              <div className="col-span-2 col-start-2 flex gap-2 sm:block sm:w-32 sm:shrink-0 sm:text-right">
                <p className="text-support font-medium tabular-nums">{at(job.scheduled_at)}</p>
                <p className="text-xs text-muted">{job.scheduled_at && fromNow(job.scheduled_at)}</p>
              </div>
              <ActionMenu trigger={<IconButton label={`Thao tác với ${job.title || 'bài đăng'}`} icon={MoreHorizontal} />} items={menu(job)} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={CalendarClock} title="Chưa có bài nào được lên lịch" action={<Button icon={CalendarPlus} onClick={() => quick.schedule()}>Lên lịch đăng</Button>}>
          Duyệt nội dung trong Studio, sau đó chọn giờ đăng.
        </EmptyState>
      )}
    </Panel>
  )
}

function TopVideos() {
  const { data, error, refetch } = useQuery({ queryKey: ['analytics', 'dashboard'], queryFn: () => api.get<AnalyticsData>('/analytics') })
  const rows = (data?.items ?? []).filter((r) => r.metrics.views != null).sort((a, b) => b.metrics.views - a.metrics.views).slice(0, 5)
  const top = rows[0]?.metrics.views || 1
  return (
    <Panel title="Video nhiều lượt xem nhất" flush actions={<More to="/analytics">Phân tích</More>}>
      {error && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? (
        <RowsSkeleton rows={3} />
      ) : rows.length ? (
        <ol className="divide-y">
          {rows.map((row) => (
            <li key={row.history_id} className="flex items-center gap-3.5 px-5 py-3">
              <VideoThumb id={row.video_id ?? null} fit="cover" className="h-11 w-8" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="flex justify-between gap-4"><span className="truncate font-medium">{row.title || 'Không có tiêu đề'}</span><span className="shrink-0 tabular-nums">{formatNumber(row.metrics.views)} <span className="text-support text-muted">lượt xem</span></span></p>
                <span className="block h-1 overflow-hidden rounded-full bg-raised" aria-hidden><span className="block h-full rounded-full bg-accent" style={{ width: `${(row.metrics.views / top) * 100}%` }} /></span>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={ChartNoAxesColumn} title="Chưa có số liệu từ Facebook">Số liệu xuất hiện sau khi bạn đăng video và bấm Cập nhật số liệu trong trang Phân tích.</EmptyState>
      )}
    </Panel>
  )
}

const SOURCES: Record<string, LucideIcon> = { publishing: Send, maintenance: Archive }

function Activity({ items }: { items: LogItem[] | undefined }) {
  return (
    <Panel title="Hoạt động gần đây" flush actions={<More to="/logs">Nhật ký</More>}>
      {!items ? (
        <RowsSkeleton rows={4} />
      ) : items.length ? (
        <ol className="px-5 py-4">
          {items.map((item) => {
            const problem = item.level === 'error' || item.level === 'warning'
            const Icon = problem ? CircleAlert : (SOURCES[item.source] ?? Cog)
            const job = item.details.job_id
            return (
              <li key={item.id} className="group relative flex gap-3 pb-4 last:pb-0">
                <span aria-hidden className="absolute bottom-0 left-[13px] top-8 w-px bg-line group-last:hidden" />
                <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-raised text-muted', item.level === 'error' && 'bg-bad/10 text-bad', item.level === 'warning' && 'bg-warn/10 text-warn')}><Icon size={14} /></span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="line-clamp-2 leading-snug [overflow-wrap:anywhere]">
                    {typeof job === 'number' ? <Link to={`/queue?status=all&job=${job}`} className="hover:underline">{item.message}</Link> : item.message}
                  </p>
                  <p className="mt-1 text-xs text-muted">{item.level === 'error' ? 'Lỗi, ' : item.level === 'warning' ? 'Cảnh báo, ' : ''}{fromNow(item.created_at)}</p>
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="px-5 py-10 text-center text-muted">Chưa có hoạt động nào.</p>
      )}
    </Panel>
  )
}
