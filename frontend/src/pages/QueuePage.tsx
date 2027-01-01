/** Job monitoring: what waits, runs, finished, failed or needs a decision. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarPlus, CircleCheck, CircleX, Clock, CloudUpload, ListVideo, MoreHorizontal, Pause, Play, RotateCw, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { TaskList } from '@/components/TaskList'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Pager, Panel, Progress, RowsSkeleton, StatusBadge, tints } from '@/components/ui/display'
import { Chip, Segmented } from '@/components/ui/form'
import { ActionMenu } from '@/components/ui/overlay'
import { AccountFilter, JobDialog, PlatformFilter } from '@/features/jobs/dialogs'
import { RETRYABLE, useJobActions } from '@/features/jobs/useJobActions'
import { useQuick } from '@/features/quick/QuickActions'
import { useAction, useDashboard, useHealth, useSettings, useTasks, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { shownStatus, statusInfo, type Tone } from '@/lib/labels'
import { fromNow } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Job, Paged } from '@/types'

const GROUPS: { status: string; label: string; icon: LucideIcon; tone: Tone }[] = [
  { status: 'draft,scheduled', label: 'Đang chờ', icon: Clock, tone: 'accent' },
  { status: 'uploading,platform_processing', label: 'Đang xử lý', icon: CloudUpload, tone: 'info' },
  { status: 'remote_scheduled,uploaded_private,published', label: 'Thành công', icon: CircleCheck, tone: 'good' },
  { status: 'failed', label: 'Thất bại', icon: CircleX, tone: 'bad' },
  { status: 'needs_review,missed', label: 'Cần xem xét', icon: TriangleAlert, tone: 'warn' },
]

export default function QueuePage() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<'posts' | 'tasks'>('posts')
  const [page, setPage] = useState(1)
  const quick = useQuick()
  const health = useHealth().data
  const counts = useDashboard().data?.jobs ?? {}
  const tasks = useTasks().data
  const status = params.get('status') ?? 'all'
  const account = params.get('account') ?? ''
  const platform = params.get('platform') ?? ''
  const jobId = Number(params.get('job')) || null
  const set = (key: string, value: string) => {
    if (key !== 'job') setPage(1)
    setParams((p) => (value ? p.set(key, value) : p.delete(key), p), { replace: true })
  }
  const query = useQuery({
    queryKey: ['jobs', status, account, platform, page],
    queryFn: () => api.get<Paged<Job>>('/jobs', { status: status === 'all' ? '' : status, account_id: account, platform, page }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items.some((j) => ['uploading', 'platform_processing'].includes(j.status)) ? 2000 : 8000),
  })
  const pause = useAction((value: boolean) => api.patch('/settings', { publishing_paused: value }), { success: () => (health?.publishing_paused ? 'Đã tiếp tục đăng bài.' : 'Đã tạm dừng toàn bộ hoạt động đăng.'), refresh: ['health', 'settings'] })
  const active = tasks?.filter((t) => ['queued', 'running'].includes(t.status)).length
  const count = (group: string) => group.split(',').reduce((sum, s) => sum + (counts[s] ?? 0), 0)
  const known = status === 'all' || status === 'cancelled' || GROUPS.some((g) => g.status === status)

  return (
    <>
      <PageHeader
        title="Hàng đợi xuất bản"
        actions={
          <>
            {health && (
              <Button icon={health.publishing_paused ? Play : Pause} loading={pause.isPending} onClick={() => pause.mutate(!health.publishing_paused)}>
                {health.publishing_paused ? 'Tiếp tục đăng bài' : 'Tạm dừng tất cả'}
              </Button>
            )}
            <Button variant="primary" icon={CalendarPlus} onClick={() => quick.schedule()}>Lên lịch đăng</Button>
          </>
        }
      />
      <div className="mb-4 space-y-2 empty:hidden">
        {health && !health.worker.ok && <Notice tone="bad" title="Worker đang dừng">Không bài nào được đăng cho tới khi worker chạy lại. Hãy mở ứng dụng bằng script khởi động.</Notice>}
        {health?.publishing_paused && <Notice tone="warn" title="Đang tạm dừng toàn bộ hoạt động đăng">Bài đến giờ được giữ lại cho tới khi bạn tiếp tục.</Notice>}
      </div>
      <Segmented className="mb-4" label="Loại công việc" value={tab} onChange={setTab} options={[{ value: 'posts', label: 'Bài đăng' }, { value: 'tasks', label: active ? `Xử lý video (${active})` : 'Xử lý video' }]} />
      {tab === 'tasks' ? (
        <Panel flush><TaskList tasks={tasks} /></Panel>
      ) : (
        <>
          <div role="group" aria-label="Lọc theo tình trạng" className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {GROUPS.map(({ status: value, label, icon: Icon, tone }) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => set('status', status === value ? '' : value)}
                className={cn('workspace-panel flex min-w-0 items-center gap-3 rounded-xl border bg-panel p-3.5 text-left shadow-card transition-colors hover:border-accent-soft/60 hover:bg-raised/60 max-sm:last:col-span-2', status === value && 'border-accent-soft bg-accent/10 ring-1 ring-accent-soft/40 hover:bg-accent/10')}
              >
                <span aria-hidden className={cn('hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg xl:flex', tints[count(value) ? tone : 'neutral'])}><Icon size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-2xl font-semibold leading-none tabular-nums">{count(value)}</span>
                  <span className="mt-1.5 block text-support leading-tight text-muted">{label}</span>
                </span>
              </button>
            ))}
          </div>
          <Panel flush>
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
              <Chip on={status === 'all'} onClick={() => set('status', '')}>Tất cả</Chip>
              <Chip on={status === 'cancelled'} count={counts.cancelled ?? 0} onClick={() => set('status', 'cancelled')}>Đã hủy</Chip>
              {!known && <Chip on onClick={() => set('status', '')}>{status.split(',').map((s) => statusInfo(s).label).join(', ')}</Chip>}
              <span className="ml-auto flex flex-wrap gap-2 max-sm:w-full max-sm:flex-nowrap"><PlatformFilter value={platform} onChange={(v) => set('platform', v)} /><AccountFilter platform={platform} value={account} onChange={(v) => set('account', v)} /></span>
            </div>
            {query.error ? (
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            ) : !query.data ? (
              <RowsSkeleton />
            ) : query.data.items.length ? (
              <ul className="divide-y">{query.data.items.map((job) => <JobRow key={job.id} job={job} onOpen={(id) => set('job', String(id))} />)}</ul>
            ) : (
              <EmptyState icon={ListVideo} title="Không có bài nào ở đây">Duyệt nội dung trong Studio rồi đăng ngay hoặc lên lịch.</EmptyState>
            )}
            {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
          </Panel>
        </>
      )}
      {jobId && <JobDialog jobId={jobId} onClose={() => set('job', '')} />}
    </>
  )
}

function JobRow({ job, onOpen }: { job: Job; onOpen: (id: number) => void }) {
  const { at } = useZone()
  const max = useSettings().data?.values.max_publish_attempts
  const actions = useJobActions(onOpen)
  const when = job.published_at ?? job.scheduled_at
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 px-4 py-3.5 transition-colors hover:bg-raised/30 md:grid-cols-[minmax(0,1fr)_11rem_8.5rem] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_10rem_8.5rem]">
      <div className="flex min-w-0 items-center gap-3.5">
        <VideoThumb id={job.video_id} fit="cover" className="h-14 w-10" />
        <div className="min-w-0">
          <button type="button" className="block max-w-full truncate text-left font-medium hover:text-accent-soft" onClick={() => onOpen(job.id)}>{job.title || 'Chưa có tiêu đề'}</button>
          <p className="mt-0.5 flex items-center gap-1.5 text-support text-muted"><PlatformIcon platform={job.platform} /><span className="truncate">{job.page_name}</span></p>
          {job.error && <p className={cn('mt-1 line-clamp-2 text-support', job.status === 'failed' ? 'text-bad' : 'text-warn')} title={job.error}>{job.error}</p>}
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        <StatusBadge status={shownStatus(job)} />
        {job.status !== 'cancelled' && <Stages job={job} />}
        {job.status === 'uploading' && <Progress value={job.progress} label="Tiến độ tải lên" />}
      </div>
      <div className="text-support tabular-nums max-md:text-right md:col-start-2 lg:col-start-auto">
        <p>{at(when)}</p>
        <p className="text-xs text-muted">{when && fromNow(when)}{job.attempts > 0 && `${when ? ', ' : ''}gửi ${job.attempts}${max ? `/${max}` : ''} lần`}</p>
      </div>
      <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-3 md:row-start-1 lg:col-start-auto lg:row-start-auto">
        {RETRYABLE.includes(job.status) && <Button size="sm" icon={RotateCw} loading={actions.pendingId === job.id} onClick={() => actions.retry(job)}>Thử lại</Button>}
        {job.paused && job.status === 'scheduled' && <Button size="sm" icon={Play} loading={actions.pendingId === job.id} onClick={() => actions.hold(job)}>Tiếp tục</Button>}
        {job.status === 'draft' && <Button size="sm" icon={Play} disabled={!job.scheduled_at} loading={actions.pendingId === job.id} onClick={() => actions.activate(job)}>Kích hoạt</Button>}
        <ActionMenu trigger={<IconButton label={`Thao tác với ${job.title || 'bài này'}`} icon={MoreHorizontal} />} items={actions.menu(job)} />
      </div>
    </li>
  )
}

const STEPS = ['Chờ tới giờ', 'Tải lên', 'Nền tảng xử lý', 'Đã đăng']
/** How far the post got. A stopped post keeps the step it stopped at. */
function Stages({ job }: { job: Job }) {
  const at = ['draft', 'scheduled', 'missed'].includes(job.status) ? 0 : ['published', 'remote_scheduled', 'uploaded_private'].includes(job.status) ? 3 : job.status === 'platform_processing' || ['finishing', 'finished'].includes(job.stage) ? 2 : 1
  const stopped = RETRYABLE.includes(job.status)
  const last = job.status === 'remote_scheduled' ? 'YouTube giữ lịch' : job.status === 'uploaded_private' ? 'Chỉ bạn xem được' : STEPS[at]
  return (
    <div>
      <div className="flex max-w-48 gap-1" role="img" aria-label={`Bước ${at + 1} trên ${STEPS.length}: ${STEPS[at]}`}>
        {STEPS.map((step, index) => (
          <span key={step} className={cn('h-1 flex-1 rounded-full bg-raised', index <= at && (stopped ? (job.status === 'failed' ? 'bg-bad' : 'bg-warn') : at === 3 ? 'bg-good' : 'bg-chart'))} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted" aria-hidden>{stopped ? `Dừng ở bước: ${STEPS[at].toLowerCase()}` : last}</p>
    </div>
  )
}
