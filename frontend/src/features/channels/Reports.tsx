/** YouTube Analytics exactly as received: nothing is added up, divided or stored here. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Chart } from '@/components/Chart'
import { Button } from '@/components/ui/button'
import { ErrorState, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Chip } from '@/components/ui/form'
import { shortDay, usePeriod } from '@/features/channels/Period'
import { PostSelect } from '@/features/channels/Posts'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatDuration, formatNumber } from '@/lib/format'
import type { Account } from '@/types'
import type { YouTubeReports } from '@/types/centers'

const SOURCES: Record<string, string> = { ADVERTISING: 'Quảng cáo', ANNOTATION: 'Chú thích', CAMPAIGN_CARD: 'Thẻ chiến dịch', END_SCREEN: 'Màn hình kết thúc', EXT_URL: 'Trang web ngoài', HASHTAGS: 'Trang hashtag', LIVE_REDIRECT: 'Chuyển từ trực tiếp', NO_LINK_EMBEDDED: 'Trình phát nhúng', NO_LINK_OTHER: 'Trực tiếp hoặc không rõ', NOTIFICATION: 'Thông báo', PLAYLIST: 'Playlist', PRODUCT_PAGE: 'Trang sản phẩm', PROMOTED: 'Quảng bá của YouTube', RELATED_VIDEO: 'Video đề xuất', SHORTS: 'Trang Shorts', SHORTS_CONTENT_LINKS: 'Liên kết trong Shorts', SOUND_PAGE: 'Trang âm thanh', SUBSCRIBER: 'Trang chủ và đăng ký', VIDEO_REMIXES: 'Video phối lại', YT_CHANNEL: 'Trang kênh', YT_OTHER_PAGE: 'Trang khác của YouTube', YT_SEARCH: 'Tìm kiếm trên YouTube' }
const regions = new Intl.DisplayNames(['vi'], { type: 'region' })
const country = (code: string) => {
  try {
    return regions.of(code) ?? code
  } catch {
    return code
  }
}
const percent = (v: number) => `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
function show(metric: string, value: string | number): string {
  const v = Number(value)
  if (metric === 'averageViewDuration') return formatDuration(v)
  if (metric === 'averageViewPercentage') return percent(v)
  if (metric === 'audienceWatchRatio') return percent(v * 100)
  if (metric === 'relativeRetentionPerformance') return v.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
  if (metric === 'estimatedRevenue') return `${v.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} USD`
  return formatNumber(v)
}
const DIMENSIONS: Record<string, [string, (value: string, titles: Record<string, string>) => string]> = {
  day: ['Ngày', (v) => v.split('-').reverse().join('/')],
  video: ['Video', (v, titles) => titles[v] || v],
  insightTrafficSourceType: ['Nguồn', (v) => SOURCES[v] ?? v],
  country: ['Quốc gia', (v) => country(v)],
  elapsedVideoTimeRatio: ['Vị trí trong video', (v) => percent(Number(v) * 100)],
}

export function Reports({ account }: { account: Account }) {
  const { at } = useZone()
  const client = useQueryClient()
  const { range, valid, picker } = usePeriod()
  const [video, setVideo] = useState('')
  const [metric, setMetric] = useState('views')
  const params = { ...range, video_id: video }
  const key = ['youtube-reports', account.id, params]
  // Dropped from memory soon after leaving the page.
  const query = useQuery({ queryKey: key, queryFn: () => api.get<YouTubeReports>(`/channels/${account.id}/reports`, params), enabled: valid, staleTime: 600_000, gcTime: 600_000, retry: false })
  const refresh = useAction(() => api.get<YouTubeReports>(`/channels/${account.id}/reports`, { ...params, refresh: true }), { onDone: (data) => client.setQueryData(key, data) })
  const data = query.data
  const { summary, daily, videos, traffic, countries, retention, revenue } = data?.reports ?? {}
  const names = data?.metrics ?? {}
  const column = daily ? daily.columns.indexOf(metric) : -1
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        <div className="w-full sm:w-64"><PostSelect account={account} none="Cả kênh" value={video} onChange={setVideo} /></div>
        <Button className="sm:ml-auto" icon={RefreshCw} loading={refresh.isPending} disabled={!valid} onClick={() => refresh.mutate(undefined)}>Lấy số mới</Button>
      </div>
      {query.error ? <Panel><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Panel> : !data ? <Panel><RowsSkeleton /></Panel> : (
        <>
          <Panel title={video ? data.titles[video] || 'Video đã chọn' : 'Cả kênh'} note={`Nguồn: ${data.source}, lấy lúc ${at(data.fetched_at)}`}>
            {summary!.rows.length ? <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">{summary!.columns.map((c, i) => <div key={c}><dt className="text-support text-muted">{names[c]?.replace(' (giây)', '') ?? c}</dt><dd className="mt-1 text-section font-semibold tabular-nums">{show(c, summary!.rows[0][i])}</dd></div>)}{revenue!.rows.length > 0 && <div><dt className="text-support text-muted">Doanh thu quảng cáo ước tính</dt><dd className="mt-1 text-section font-semibold tabular-nums">{show('estimatedRevenue', revenue!.rows[0][0])}</dd></div>}</dl> : <p className="text-muted">{summary!.reason}</p>}
            {!revenue!.rows.length && <p className="mt-4 border-t pt-3 text-support text-muted">Doanh thu quảng cáo: {revenue!.reason}</p>}
          </Panel>
          <Panel title="Theo ngày">
            {column > 0 ? (
              <>
                <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Chỉ số theo ngày">{daily!.columns.slice(1).map((c) => <Chip key={c} on={c === metric} onClick={() => setMetric(c)}>{names[c]?.replace(' (giây)', '') ?? c}</Chip>)}</div>
                <Chart kind="line" axis="Ngày" name={names[metric] ?? metric} format={(v) => show(metric, v)} items={daily!.rows.map((r) => ({ key: r[0], label: shortDay(String(r[0])), value: Number(r[column]) }))} />
                <details className="mt-3"><summary className="cursor-pointer text-support text-muted">Xem dạng bảng</summary><div className="mt-2 max-h-80 overflow-y-auto"><Grid report={daily!} names={names} titles={data.titles} /></div></details>
              </>
            ) : <p className="text-muted">{daily!.reason}</p>}
          </Panel>
          {video ? <Panel title="Giữ chân người xem" note="Tỷ lệ người xem ở từng đoạn của video">{retention!.rows.length ? <><Chart kind="line" axis="Vị trí trong video" name="Tỷ lệ xem" format={(v) => show('audienceWatchRatio', v)} items={retention!.rows.map((r) => ({ key: r[0], label: percent(Number(r[0]) * 100), value: Number(r[1]) }))} /><details className="mt-3"><summary className="cursor-pointer text-support text-muted">Xem dạng bảng</summary><div className="mt-2 max-h-80 overflow-y-auto"><Grid report={retention!} names={names} titles={data.titles} /></div></details></> : <p className="text-muted">{retention!.reason}</p>}</Panel>
            : <Panel title="Video xem nhiều nhất" flush>{videos!.rows.length ? <Grid report={videos!} names={names} titles={data.titles} /> : <p className="p-5 text-muted">{videos!.reason}</p>}</Panel>}
          <div className="grid items-start gap-5 xl:grid-cols-2">
            {[traffic!, countries!].map((report) => <Panel key={report.label} title={report.label} flush>{report.rows.length ? <Grid report={report} names={names} titles={data.titles} /> : <p className="p-5 text-muted">{report.reason}</p>}</Panel>)}
          </div>
        </>
      )}
      <p className="text-support text-muted">Số liệu đọc trực tiếp từ YouTube mỗi lần mở và không được lưu. YouTube tính ngày theo giờ Thái Bình Dương và thường trễ vài ngày.</p>
    </>
  )
}

function Grid({ report, names, titles }: { report: YouTubeReports['reports'][string]; names: Record<string, string>; titles: Record<string, string> }) {
  const [first, ...rest] = report.columns
  const [label, read] = DIMENSIONS[first] ?? [first, String]
  return (
    <Table head={<><Th>{label}</Th>{rest.map((c) => <Th key={c} right>{names[c]?.replace(' (giây)', '') ?? c}</Th>)}</>}>
      {report.rows.map((row) => <tr key={row[0]}><Td className="min-w-40">{read(String(row[0]), titles)}</Td>{rest.map((c, i) => <Td key={c} right className="whitespace-nowrap">{show(c, row[i + 1])}</Td>)}</tr>)}
    </Table>
  )
}
