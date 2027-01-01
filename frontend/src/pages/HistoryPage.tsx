/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Clapperboard, ExternalLink, History, PanelRightOpen } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Pager, Panel, RowsSkeleton } from '@/components/ui/display'
import { SearchInput } from '@/components/ui/form'
import { AccountFilter, JobDialog } from '@/features/jobs/dialogs'
import { useDebounced, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import type { HistoryItem, Paged } from '@/types'

export default function HistoryPage() {
  const [search, setSearch] = useState('')
  const [account, setAccount] = useState('')
  const [page, setPage] = useState(1)
  const [job, setJob] = useState<number | null>(null)
  const term = useDebounced(search)
  const { at } = useZone()
  const query = useQuery({ queryKey: ['jobs', 'history', term, account, page], queryFn: () => api.get<Paged<HistoryItem>>('/publishing/history', { search: term, account_id: account, page }), placeholderData: keepPreviousData })
  return (
    <>
      <PageHeader title="Lịch sử đăng bài" note="Chỉ gồm bài mà Facebook đã xác nhận xuất bản." />
      <div className="filter-bar">
        <SearchInput label="Tìm theo tiêu đề" className="w-full sm:w-72" value={search} onChange={(v) => (setSearch(v), setPage(1))} />
        <AccountFilter value={account} onChange={(v) => (setAccount(v), setPage(1))} />
      </div>
      <Panel flush>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !query.data ? <RowsSkeleton /> : query.data.items.length ? (
          <ul className="divide-y">
            {query.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start gap-4 px-5 py-4 sm:flex-nowrap">
                <VideoThumb id={item.video_id} fit="cover" className="h-16 w-12 rounded-lg" />
                <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                  <p className="font-medium">{item.title || 'Không có tiêu đề'}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-support text-muted"><PlatformIcon platform="facebook" /> {item.page_name}, đăng lúc {at(item.published_at)}</p>
                  <details className="mt-1.5 text-support text-muted"><summary className="cursor-pointer">Nội dung đã gửi</summary><p className="mt-2 max-w-prose whitespace-pre-wrap rounded-lg bg-canvas p-3.5 text-sm text-ink [overflow-wrap:anywhere]">{item.text}</p><p className="mt-2">Mã video trên Facebook: {item.remote_video_id}</p></details>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.job_id && <Button size="sm" variant="ghost" icon={PanelRightOpen} onClick={() => setJob(item.job_id)}>Chi tiết</Button>}
                  {item.video_id && <Button asChild size="sm" variant="ghost"><Link to={`/studio/${item.video_id}`}><Clapperboard size={14} /> Mở Studio</Link></Button>}
                  {item.permalink && <Button asChild size="sm"><a href={item.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Xem bài</a></Button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={History} title={term || account ? 'Không có bài nào khớp' : 'Chưa đăng bài nào'} action={term || account ? <Button onClick={() => { setSearch(''); setAccount(''); setPage(1) }}>Xóa bộ lọc</Button> : <Button asChild><Link to="/library?status=approved">Xem nội dung đã duyệt</Link></Button>} />}
        {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
      </Panel>
      {job && <JobDialog jobId={job} onClose={() => setJob(null)} />}
    </>
  )
}
