/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarClock, CircleCheck, CircleDashed, Link2, TriangleAlert, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Panel, RowsSkeleton, Skeleton, StatusBadge } from '@/components/ui/display'
import { useHealth, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatBytes, formatNumber } from '@/lib/format'
import { fromNow } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { AnalyticsRow, Dashboard, ModelList } from '@/types'

export default function DashboardPage() {
  const { data, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<Dashboard>('/dashboard'),
    refetchInterval: 10_000,
  })
  const { at } = useZone()
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const stats: [string, number | undefined, string, boolean?][] = [
    ['Video trong thư viện', data?.videos, '/library'],
    ['Đang xử lý', data?.processing, '/library?status=processing'],
    ['Chờ duyệt', data?.awaiting_approval, '/library?status=awaiting_approval'],
    ['Đã lên lịch', data?.scheduled, '/queue?status=scheduled'],
    ['Đã đăng', data?.published, '/history'],
    ['Thất bại', data?.failed, '/queue?status=failed', true],
    ['Cần bạn quyết định', data?.attention, '/queue?status=needs_review,missed', true],
  ]
  return (
    <>
      <PageHeader
        title="Tổng quan"
        actions={
          <Button asChild variant="primary">
            <Link to="/library?import=1">
              <Upload size={15} /> Nhập video
            </Link>
          </Button>
        }
      />
      <dl className="mb-5 grid grid-cols-2 overflow-hidden rounded-lg border bg-line [gap:1px] sm:grid-cols-4 xl:grid-cols-7">
        {stats.map(([label, value, to, alert]) => (
          <Link key={label} to={to} className="flex flex-col justify-between gap-2 bg-panel p-4 transition-colors last:col-span-2 last:sm:col-span-1 hover:bg-raised">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className={cn('text-2xl font-semibold tabular-nums', alert && value ? 'text-warn' : '')}>
              {value === undefined ? <Skeleton className="h-8 w-12" /> : formatNumber(value)}
            </dd>
          </Link>
        ))}
      </dl>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <Panel title="Sắp đăng" flush actions={<MoreLink to="/calendar">Mở lịch</MoreLink>}>
            {!data ? (
              <RowsSkeleton rows={3} />
            ) : data.upcoming.length ? (
              <ul className="divide-y">
                {data.upcoming.map((job) => (
                  <li key={job.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <Link to={`/studio/${job.video_id}`} className="block truncate font-medium hover:underline">
                        {job.title || 'Chưa có tiêu đề'}
                      </Link>
                      <p className="truncate text-xs text-muted">{job.page_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular-nums">{at(job.scheduled_at)}</p>
                      <p className="text-xs text-muted">{job.scheduled_at && fromNow(job.scheduled_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={CalendarClock} title="Chưa có bài nào được lên lịch">
                Duyệt nội dung trong Studio, sau đó chọn giờ đăng.
              </EmptyState>
            )}
          </Panel>
          <Performance />
        </div>
        <div className="space-y-5">
          <SystemPanel />
          <Panel title="Hoạt động gần đây" flush actions={<MoreLink to="/logs">Xem nhật ký</MoreLink>}>
            {data?.activity.length ? (
              <ul className="divide-y">
                {data.activity.map((item) => (
                  <li key={item.id} className="space-y-1 px-4 py-2.5">
                    <p className="line-clamp-2 [overflow-wrap:anywhere]">{item.message}</p>
                    <p className="flex justify-between text-xs text-muted">
                      <StatusBadge status={item.level} />
                      {fromNow(item.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-muted">Chưa có hoạt động nào.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}

const MoreLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="flex items-center gap-1 text-xs text-muted hover:text-ink">
    {children} <ArrowRight size={13} />
  </Link>
)

function Performance() {
  const { data } = useQuery({
    queryKey: ['analytics', 'dashboard'],
    queryFn: () => api.get<{ items: AnalyticsRow[] }>('/analytics'),
  })
  const health = useHealth().data
  const rows = data?.items.filter((row) => row.metrics.views != null) ?? []
  if (health && !health.facebook.connected)
    return (
      <Panel title="Kết nối Facebook">
        <ol className="list-decimal space-y-2 pl-5 leading-relaxed text-muted marker:text-ink">
          <li>Tạo ứng dụng trên Meta for Developers và lấy Page Access Token.</li>
          <li>Dán token vào trang Tài khoản kết nối. Token được cất ngoài cơ sở dữ liệu.</li>
          <li>Bấm Kiểm tra để xác nhận quyền đăng Reels.</li>
        </ol>
        <Button asChild className="mt-4">
          <Link to="/accounts">
            <Link2 size={15} /> Kết nối Page
          </Link>
        </Button>
      </Panel>
    )
  return (
    <Panel title="Video nhiều lượt xem nhất" flush actions={<MoreLink to="/analytics">Phân tích</MoreLink>}>
      {rows.length ? (
        <ul className="divide-y">
          {[...rows]
            .sort((a, b) => b.metrics.views - a.metrics.views)
            .slice(0, 5)
            .map((row) => (
              <li key={row.history_id} className="flex justify-between gap-4 px-4 py-2.5">
                <span className="truncate">{row.title || 'Không có tiêu đề'}</span>
                <span className="tabular-nums text-muted">{formatNumber(row.metrics.views)} lượt xem</span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-muted">Chưa có số liệu từ Facebook.</p>
      )}
    </Panel>
  )
}

function SystemPanel() {
  const health = useHealth().data
  const models = useQuery({ queryKey: ['models'], queryFn: () => api.get<ModelList>('/ai/models'), refetchInterval: 60_000 }).data
  const rows: [string, 'ok' | 'off' | 'problem', string][] = health
    ? [
        ['Worker nền', health.worker.ok ? 'ok' : 'problem', health.worker.ok ? 'Đang chạy' : 'Đã dừng'],
        [
          'Facebook API',
          health.facebook.ok ? 'ok' : health.facebook.connected ? 'problem' : 'off',
          health.facebook.connected ? `${health.facebook.connected} Page, ${health.facebook.graph_api_version}` : 'Chưa kết nối',
        ],
        ['FFmpeg', health.ffmpeg.ok ? 'ok' : 'problem', health.ffmpeg.ok ? 'Sẵn sàng' : 'Chưa cài'],
        ['Ollama', models?.available ? 'ok' : 'off', models?.available ? `${models.models.length} mô hình` : 'Không bắt buộc, chưa chạy'],
        [
          'Whisper',
          health.whisper.ready ? 'ok' : 'off',
          health.whisper.ready ? `Mô hình ${health.whisper.model}` : 'Không bắt buộc, chưa cài đủ',
        ],
        ['Ổ đĩa', 'ok', `Còn ${formatBytes(health.disk.free)}`],
      ]
    : []
  return (
    <Panel title="Trạng thái hệ thống" flush>
      {!health ? (
        <RowsSkeleton rows={4} />
      ) : (
        <ul className="divide-y">
          {rows.map(([name, state, text]) => {
            const Icon = { ok: CircleCheck, off: CircleDashed, problem: TriangleAlert }[state]
            return (
              <li key={name} className="flex items-center gap-3 px-4 py-2.5">
                <Icon size={15} className={cn(state === 'ok' ? 'text-good' : state === 'problem' ? 'text-warn' : 'text-muted')} />
                <span className="flex-1">{name}</span>
                <span className="truncate text-xs text-muted">{text}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
