/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Ban, ListPlus, ListVideo, MoreVertical, PanelRightOpen, Play, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TaskList } from '@/components/TaskList'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Pager, Panel, Progress, RowsSkeleton, StatusBadge, Table, Tabs, Td, Th } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { ActionMenu, useConfirm } from '@/components/ui/overlay'
import { AccountFilter, BulkScheduleDialog, JobDialog } from '@/features/jobs/dialogs'
import { useAction, useHealth, useTasks, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { JOB_STATUSES, statusInfo } from '@/lib/labels'
import type { Job, Paged } from '@/types'

const OPEN = 'scheduled,uploading,platform_processing,failed,needs_review,missed'

export default function QueuePage() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState('posts')
  const [bulk, setBulk] = useState(false)
  const [page, setPage] = useState(1)
  const confirm = useConfirm()
  const { at } = useZone()
  const health = useHealth().data
  const tasks = useTasks().data
  const status = params.get('status') ?? OPEN
  const account = params.get('account') ?? ''
  const jobId = Number(params.get('job')) || null
  const set = (key: string, value: string) => {
    setPage(1)
    setParams((p) => (value ? p.set(key, value) : p.delete(key), p))
  }
  const query = useQuery({
    queryKey: ['jobs', status, account, page],
    queryFn: () => api.get<Paged<Job>>('/jobs', { status: status === 'all' ? '' : status, account_id: account, page }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items.some((j) => ['uploading', 'platform_processing'].includes(j.status)) ? 2000 : 8000),
  })
  const act = useAction(({ id, path }: { id: number; path: string }) => api.post(`/jobs/${id}/${path}`), { success: 'Đã cập nhật.', refresh: ['jobs', 'dashboard', 'videos'] })
  const cancel = (job: Job) =>
    void confirm({ title: 'Hủy bài này?', body: `${job.title || 'Bài chưa có tiêu đề'} trên ${job.page_name}`, action: 'Hủy bài', danger: true }).then((ok) => ok && act.mutate({ id: job.id, path: 'cancel' }))
  const options: [string, string][] = [[OPEN, 'Đang mở'], ['all', 'Tất cả'], ['needs_review,missed', 'Cần bạn quyết định'], ...JOB_STATUSES.map((s) => [s, statusInfo(s).label] as [string, string])]
  if (!options.some(([value]) => value === status)) options.push([status, 'Bộ lọc hiện tại'])

  return (
    <>
      <PageHeader title="Hàng đợi xuất bản" actions={<Button variant="primary" icon={ListPlus} onClick={() => setBulk(true)}>Lên lịch hàng loạt</Button>} />
      <div className="mb-4 space-y-2 empty:hidden">
        {health && !health.worker.ok && <Notice tone="bad" title="Worker đang dừng">Không bài nào được đăng cho tới khi worker chạy lại. Hãy mở ứng dụng bằng script khởi động.</Notice>}
        {health?.publishing_paused && <Notice tone="warn" title="Đang tạm dừng toàn bộ hoạt động đăng">Bài đến giờ sẽ được giữ lại. Bấm Tiếp tục đăng bài ở thanh trên để chạy tiếp.</Notice>}
      </div>
      <Panel flush>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            {
              id: 'posts',
              label: 'Bài đăng',
              content: (
                <>
                  <div className="flex flex-wrap gap-2 border-b p-3">
                    <Select aria-label="Trạng thái" className="w-52" value={status} onChange={(e) => set('status', e.target.value)} options={options} />
                    <AccountFilter value={account} onChange={(v) => set('account', v)} />
                  </div>
                  {query.error ? (
                    <ErrorState error={query.error} onRetry={() => void query.refetch()} />
                  ) : !query.data ? (
                    <RowsSkeleton />
                  ) : query.data.items.length ? (
                    <Table head={<><Th>Bài</Th><Th>Page</Th><Th>Trạng thái</Th><Th>Thời điểm</Th><Th /></>}>
                      {query.data.items.map((job) => (
                        <tr key={job.id} className="hover:bg-raised/50">
                          <Td className="min-w-52 max-w-sm">
                            <button type="button" className="block max-w-full truncate text-left font-medium hover:underline" onClick={() => set('job', String(job.id))}>{job.title || 'Chưa có tiêu đề'}</button>
                            {job.error && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{job.error}</p>}
                          </Td>
                          <Td className="text-muted">{job.page_name}</Td>
                          <Td className="min-w-40">
                            <StatusBadge status={job.status} />
                            {job.status === 'uploading' && <Progress value={job.progress} label="Tiến độ tải lên" />}
                          </Td>
                          <Td className="whitespace-nowrap tabular-nums">{at(job.published_at ?? job.scheduled_at)}</Td>
                          <Td className="py-1.5">
                            <ActionMenu
                              trigger={<IconButton label="Thao tác" icon={MoreVertical} />}
                              items={[
                                { label: 'Xem chi tiết', icon: PanelRightOpen, onSelect: () => set('job', String(job.id)) },
                                job.status === 'draft' && { label: 'Kích hoạt lịch', icon: Play, disabled: !job.scheduled_at, onSelect: () => act.mutate({ id: job.id, path: 'activate' }) },
                                ['failed', 'missed', 'needs_review'].includes(job.status) && { label: 'Thử lại', icon: RotateCw, onSelect: () => act.mutate({ id: job.id, path: 'retry' }) },
                                !['published', 'cancelled', 'platform_processing'].includes(job.status) && { label: 'Hủy bài', icon: Ban, danger: true, onSelect: () => cancel(job) },
                              ]}
                            />
                          </Td>
                        </tr>
                      ))}
                    </Table>
                  ) : (
                    <EmptyState icon={ListVideo} title="Không có bài nào ở đây">Duyệt nội dung trong Studio rồi đăng ngay hoặc lên lịch.</EmptyState>
                  )}
                  {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
                </>
              ),
            },
            { id: 'tasks', label: 'Xử lý video', badge: tasks?.filter((t) => ['queued', 'running'].includes(t.status)).length, content: <TaskList tasks={tasks} /> },
          ]}
        />
      </Panel>
      {bulk && <BulkScheduleDialog onClose={() => setBulk(false)} />}
      {jobId && <JobDialog jobId={jobId} onClose={() => set('job', '')} />}
    </>
  )
}
