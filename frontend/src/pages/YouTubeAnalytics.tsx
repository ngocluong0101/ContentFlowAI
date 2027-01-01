/**
 * YouTube numbers exactly as the API returned them. YouTube's policy forbids new metrics made from its data and
 * mixing it with other platforms, so there are no totals, rates or trends here.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { ChartNoAxesColumn } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { VideoThumb } from '@/components/VideoThumb'
import { Button } from '@/components/ui/button'
import { EmptyState, Notice, Panel, Table, Td, Th } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { Tip } from '@/components/ui/overlay'
import { useAccounts, useZone } from '@/hooks/data'
import { formatNumber } from '@/lib/format'
import type { AnalyticsData } from '@/types'

export function YouTubeAnalytics({ data }: { data: AnalyticsData }) {
  const { at } = useZone()
  const accounts = useAccounts().data?.items.filter((a) => a.platform === 'youtube') ?? []
  const [sort, setSort] = useState('date')
  const rows = sort === 'date' ? data.items : [...data.items].sort((a, b) => (b.metrics[sort] ?? -1) - (a.metrics[sort] ?? -1))
  const problems = accounts.filter((a) => a.status === 'error')
  if (!rows.length)
    return <Panel><EmptyState icon={ChartNoAxesColumn} title="Chưa có video YouTube nào trong khoảng này" action={!accounts.length && <Button asChild><Link to="/accounts?connect=youtube">Kết nối YouTube</Link></Button>}>Số liệu xuất hiện sau khi bạn đăng qua ứng dụng và bấm Cập nhật số liệu.</EmptyState></Panel>
  return (
    <div className="space-y-5">
      {problems.map((a) => <Notice key={a.id} tone="warn" title={`Không lấy được số liệu của ${a.name}`}>{a.last_error}</Notice>)}
      <Panel title="Từng video" note="Số liệu gốc từ YouTube Data API. Lượt xem ở đây không cùng cách tính với Facebook nên không cộng chung." actions={<Select aria-label="Sắp xếp" className="w-52" value={sort} onChange={(e) => setSort(e.target.value)} options={[['date', 'Mới đăng trước'], ...Object.entries(data.metrics).map(([key, name]): [string, string] => [key, `${name} cao nhất`])]} />} flush>
        <Table head={<><Th>Video</Th><Th>Đăng lúc</Th>{Object.entries(data.metrics).map(([key, name]) => <Th key={key} right>{name}</Th>)}<Th>Lấy số liệu lúc</Th></>}>
          {rows.map((row) => (
            <tr key={row.history_id} className="transition-colors hover:bg-raised/40">
              <Td className="min-w-60">
                <span className="flex items-center gap-3">
                  <VideoThumb id={row.video_id} fit="cover" className="h-11 w-8" />
                  <span className="min-w-0"><a href={row.permalink} target="_blank" rel="noreferrer" className="line-clamp-2 font-medium hover:text-accent-soft">{row.title || 'Không có tiêu đề'}</a><span className="text-xs text-muted">{row.page_name}</span></span>
                </span>
              </Td>
              <Td className="whitespace-nowrap tabular-nums text-muted">{at(row.published_at)}</Td>
              {Object.keys(data.metrics).map((key) => <Td key={key} right>{row.metrics[key] != null ? formatNumber(row.metrics[key]) : <Tip text={row.unavailable[key] || 'Chưa cập nhật số liệu cho video này.'}><span tabIndex={0} className="text-xs text-muted underline decoration-dotted underline-offset-4">Không khả dụng</span></Tip>}</Td>)}
              <Td className="whitespace-nowrap tabular-nums text-muted">{row.fetched_at ? at(row.fetched_at) : 'Chưa cập nhật'}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
      <p className="text-support text-muted">Thời gian xem, tỷ lệ giữ chân và người đăng ký cần YouTube Analytics API, hiện chưa tích hợp. Xem các chỉ số này trong YouTube Studio.</p>
    </div>
  )
}
