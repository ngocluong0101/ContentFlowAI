/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ExternalLink, History } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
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
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput label="Tìm theo tiêu đề" className="w-72" value={search} onChange={(v) => (setSearch(v), setPage(1))} />
        <AccountFilter value={account} onChange={(v) => (setAccount(v), setPage(1))} />
      </div>
      <Panel flush>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !query.data ? <RowsSkeleton /> : query.data.items.length ? (
          <ul className="divide-y">
            {query.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start gap-4 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{item.title || 'Không có tiêu đề'}</p>
                  <p className="text-xs text-muted">{item.page_name}, {at(item.published_at)}</p>
                  <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer">Nội dung đã gửi</summary><p className="mt-2 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{item.text}</p><p className="mt-2">Mã video trên Facebook: {item.remote_video_id}</p></details>
                </div>
                <div className="flex gap-2">
                  {item.job_id && <Button size="sm" variant="ghost" onClick={() => setJob(item.job_id)}>Chi tiết</Button>}
                  {item.video_id && <Button asChild size="sm" variant="ghost"><Link to={`/studio/${item.video_id}`}>Mở Studio</Link></Button>}
                  {item.permalink && <Button asChild size="sm"><a href={item.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Xem bài</a></Button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={History} title={term || account ? 'Không có bài nào khớp' : 'Chưa đăng bài nào'} />}
        {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
      </Panel>
      {job && <JobDialog jobId={job} onClose={() => setJob(null)} />}
    </>
  )
}
