/**
 * Facebook and YouTube side by side but never added together. YouTube's numbers are shown in the
 * order of posting, as received, because its policies rule out totals and rankings made by us.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery } from '@tanstack/react-query'
import { ChartNoAxesColumn } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { VideoThumb } from '@/components/VideoThumb'
import { EmptyState, ErrorState, More, Panel, RowsSkeleton, Skeleton } from '@/components/ui/display'
import { Segmented } from '@/components/ui/form'
import { useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import type { AnalyticsData } from '@/types'

const Chart = lazy(() => import('@/components/Chart').then((m) => ({ default: m.Chart })))
const shortDate = (date: string) => date.slice(5, 10).split('-').reverse().join('/')

export function Performance() {
  const [platform, setPlatform] = useState<'facebook' | 'youtube'>('facebook')
  const { at } = useZone()
  const { data, error, refetch } = useQuery({ queryKey: ['analytics', 'dashboard', platform], queryFn: () => api.get<AnalyticsData>('/analytics', { platform }) })
  const facebook = platform === 'facebook'
  const known = (data?.items ?? []).filter((r) => r.metrics.views != null)
  const rows = (facebook ? [...known].sort((a, b) => b.metrics.views - a.metrics.views) : [...known].sort((a, b) => b.published_at.localeCompare(a.published_at))).slice(0, 5)
  const top = rows[0]?.metrics.views || 1
  const trend = facebook ? (data?.trend.views ?? []) : []
  return (
    <Panel
      title="Hiệu suất nội dung"
      flush
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="Nền tảng" value={platform} onChange={setPlatform} options={[{ value: 'facebook', label: 'Facebook' }, { value: 'youtube', label: 'YouTube' }]} />
          <More to="/analytics">Phân tích</More>
        </div>
      }
    >
      {error && !data ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? (
        <RowsSkeleton rows={3} />
      ) : rows.length ? (
        <>
          {trend.length > 1 && (
            <div className="border-b px-4 pb-2 pt-4">
              <p className="mb-2 px-1 text-support text-muted">Tổng lượt xem cộng dồn tại mỗi ngày bạn cập nhật số liệu</p>
              <Suspense fallback={<Skeleton className="h-64" />}>
                <Chart kind="line" name="Lượt xem trên Facebook theo thời gian" items={trend.map((p) => ({ key: p.date, label: shortDate(p.date), value: p.value }))} format={(v) => formatNumber(Math.round(v))} />
              </Suspense>
            </div>
          )}
          <p className="px-5 pt-3.5 text-support font-medium text-muted">{facebook ? 'Video nhiều lượt xem nhất' : 'Video đăng gần đây'}</p>
          <ol className="divide-y">
            {rows.map((row) => (
              <li key={row.history_id} className="flex items-center gap-3.5 px-5 py-3">
                <VideoThumb id={row.video_id ?? null} fit="cover" className="h-11 w-8" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="flex justify-between gap-4"><span className="truncate font-medium">{row.title || 'Không có tiêu đề'}</span><span className="shrink-0 font-semibold tabular-nums">{formatNumber(row.metrics.views)} <span className="text-support font-normal text-muted">lượt xem</span></span></p>
                  {facebook ? (
                    <span className="block h-1 overflow-hidden rounded-full bg-raised" aria-hidden><span className="block h-full rounded-full bg-chart" style={{ width: `${(row.metrics.views / top) * 100}%` }} /></span>
                  ) : (
                    <p className="truncate text-xs text-muted">{row.page_name}, đăng {at(row.published_at)}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <EmptyState icon={ChartNoAxesColumn} title={`Chưa có số liệu từ ${facebook ? 'Facebook' : 'YouTube'}`}>Số liệu xuất hiện sau khi bạn đăng video và bấm Cập nhật số liệu trong trang Phân tích.</EmptyState>
      )}
    </Panel>
  )
}
