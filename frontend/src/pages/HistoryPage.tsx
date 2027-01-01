/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Clapperboard, ExternalLink, History, PanelRightOpen, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, PageHeader, Pager, Panel, RowsSkeleton } from '@/components/ui/display'
import { SearchInput } from '@/components/ui/form'
import { ManualPostDialog } from '@/features/publishing/ManualPostDialog'
import { AccountFilter, JobDialog, PlatformFilter } from '@/features/jobs/dialogs'
import { useConfirm } from '@/components/ui/overlay'
import { useAction, useDebounced, useZone } from '@/hooks/data'
import { PLATFORM_NAMES, PRIVACY } from '@/lib/labels'
import { api } from '@/lib/api'
import type { HistoryItem, Paged } from '@/types'

export default function HistoryPage() {
  const [search, setSearch] = useState('')
  const [account, setAccount] = useState('')
  const [platform, setPlatform] = useState('')
  const [manual, setManual] = useState(false)
  const confirm = useConfirm()
  const remove = useAction((id: number) => api.delete(`/publishing/history/${id}`), { success: 'Đã xóa ghi nhận.', refresh: ['jobs'] })
  const filtered = Boolean(search.trim() || account || platform)
  const [page, setPage] = useState(1)
  const [job, setJob] = useState<number | null>(null)
  const term = useDebounced(search)
  const { at } = useZone()
  const query = useQuery({ queryKey: ['jobs', 'history', term, account, platform, page], queryFn: () => api.get<Paged<HistoryItem>>('/publishing/history', { search: term, account_id: account, platform, page }), placeholderData: keepPreviousData })
  return (
    <>
      <PageHeader title="Lịch sử đăng bài" note="Gồm bài nền tảng đã xác nhận và bài bạn tự ghi nhận." actions={<Button icon={Plus} onClick={() => setManual(true)}>Ghi nhận bài đăng tay</Button>} />
      <div className="filter-bar">
        <SearchInput label="Tìm theo tiêu đề" className="w-full sm:w-72" value={search} onChange={(v) => (setSearch(v), setPage(1))} />
        <PlatformFilter manual value={platform} onChange={(v) => (setPlatform(v), setAccount(''), setPage(1))} />
        <AccountFilter platform={platform} value={account} onChange={(v) => (setAccount(v), setPage(1))} />
      </div>
      <Panel flush>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !query.data ? <RowsSkeleton /> : query.data.items.length ? (
          <ul className="divide-y">
            {query.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start gap-4 px-5 py-4 sm:flex-nowrap">
                <VideoThumb id={item.video_id} fit="cover" className="h-16 w-12 rounded-lg" />
                <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                  <p className="font-medium">{item.title || 'Không có tiêu đề'}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-support text-muted"><PlatformIcon platform={item.platform} /> {item.page_name || PLATFORM_NAMES[item.platform]}, {item.visibility === 'private' ? 'tải lên' : 'đăng'} lúc {at(item.published_at)}{item.source === 'manual' && <Badge>Đăng tay</Badge>}{['private', 'unlisted'].includes(item.visibility) && <Badge>{PRIVACY[item.visibility].label}</Badge>}</p>
                  <details className="mt-1.5 text-support text-muted"><summary className="cursor-pointer">Nội dung đã gửi</summary><p className="mt-2 max-w-prose whitespace-pre-wrap rounded-lg bg-canvas p-3.5 text-sm text-ink [overflow-wrap:anywhere]">{item.text}</p><p className="mt-2">Mã video: {item.remote_video_id || 'không có'}</p></details>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.job_id && <Button size="sm" variant="ghost" icon={PanelRightOpen} onClick={() => setJob(item.job_id)}>Chi tiết</Button>}
                  {item.video_id && <Button asChild size="sm" variant="ghost"><Link to={`/studio/${item.video_id}`}><Clapperboard size={14} /> Mở Studio</Link></Button>}
                  {item.permalink && <Button asChild size="sm"><a href={item.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Xem bài</a></Button>}
                  {item.source === 'manual' && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => void confirm({ title: 'Xóa ghi nhận này?', body: 'Bài trên nền tảng không bị ảnh hưởng.', action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(item.id))}>Xóa</Button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={History} title={filtered ? 'Không có bài nào khớp' : 'Chưa đăng bài nào'} action={filtered ? <Button onClick={() => { setSearch(''); setAccount(''); setPlatform(''); setPage(1) }}>Xóa bộ lọc</Button> : <Button asChild><Link to="/library?status=approved">Xem nội dung đã duyệt</Link></Button>} />}
        {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
      </Panel>
      {manual && <ManualPostDialog onClose={() => setManual(false)} />}
      {job && <JobDialog jobId={job} onClose={() => setJob(null)} />}
    </>
  )
}
