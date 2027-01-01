/** The next seven days, with real posts and planned ideas kept visibly apart. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CalendarDays, CalendarPlus, Lightbulb, List, MoreHorizontal, Plus } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, More, Panel, RowsSkeleton, StatusBadge, eventTint, tones } from '@/components/ui/display'
import { Segmented } from '@/components/ui/form'
import { ActionMenu } from '@/components/ui/overlay'
import { useJobActions } from '@/features/jobs/useJobActions'
import { useQuick } from '@/features/quick/QuickActions'
import { useIdeas } from '@/features/research/shared'
import { useStored, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { JOB_STATUSES, statusInfo } from '@/lib/labels'
import { addDays, addMinutes, fromNow, toWall, wallToIso } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Dashboard, Job, Paged } from '@/types'
import type { Idea } from '@/types/centers'

const IdeaDialog = lazy(() => import('@/features/research/IdeaDialog').then((m) => ({ default: m.IdeaDialog })))
const SHOWN = JOB_STATUSES.filter((s) => s !== 'cancelled').join(',')
const PER_DAY = 3
const dayName = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', weekday: 'short' })

export function Schedule({ data }: { data: Dashboard | undefined }) {
  const [view, setView] = useStored<'week' | 'list'>('dashboard-schedule', 'week')
  const { zone } = useZone()
  const quick = useQuick()
  const today = toWall(new Date(), zone).slice(0, 10)
  const days = Array.from({ length: 7 }, (_, i) => addDays(`${today}T00:00`, i).slice(0, 10))
  const end = addDays(`${today}T00:00`, 7)
  const week = useQuery({
    queryKey: ['jobs', 'dashboard-week', today, zone],
    queryFn: () => api.get<Paged<Job>>('/jobs', { since: wallToIso(`${today}T00:00`, zone), until: wallToIso(end, zone), status: SHOWN, page_size: 200 }),
    refetchInterval: 30_000,
  })
  const jobs = week.data?.items
  const ideas = useIdeas({ since: today, until: days[6], account_id: null }).data?.items.filter((i) => i.planned_on && !['scheduled', 'published', 'measured'].includes(i.stage)) ?? []
  const nothing = data && jobs && !data.upcoming.length && !jobs.length && !ideas.length
  return (
    <Panel
      title="Bài đăng sắp tới"
      flush
      actions={
        <div className="flex items-center gap-3">
          {!nothing && <Segmented label="Cách xem lịch" className="hidden md:inline-flex" value={view} onChange={setView} options={[{ value: 'week', label: '7 ngày tới', icon: CalendarDays, iconOnly: true }, { value: 'list', label: 'Danh sách', icon: List, iconOnly: true }]} />}
          <More to="/calendar">Mở lịch</More>
        </div>
      }
    >
      {week.error && !jobs ? <ErrorState error={week.error} onRetry={() => void week.refetch()} /> : !data || !jobs ? (
        <RowsSkeleton rows={3} />
      ) : nothing ? (
        <EmptyState icon={CalendarClock} title="Chưa có bài nào được lên lịch" action={<Button icon={CalendarPlus} onClick={() => quick.schedule()}>Lên lịch đăng</Button>}>
          Duyệt nội dung trong Studio, sau đó chọn giờ đăng.
        </EmptyState>
      ) : (
        <>
          {view === 'week' && <Week days={days} jobs={jobs} ideas={ideas} zone={zone} />}
          <div className={cn(view === 'week' && 'md:hidden')}><Upcoming jobs={data.upcoming} /></div>
        </>
      )}
    </Panel>
  )
}

function Week({ days, jobs, ideas, zone }: { days: string[]; jobs: Job[]; ideas: Idea[]; zone: string }) {
  const quick = useQuick()
  const now = toWall(new Date(), zone)
  const [idea, setIdea] = useState<Idea | null>(null)
  return (
    <>
    <ol aria-label="Lịch 7 ngày tới" className="hidden grid-cols-7 divide-x md:grid">
      {days.map((day, index) => {
        const posts = jobs.filter((j) => j.scheduled_at && toWall(j.scheduled_at, zone).startsWith(day)).sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!))
        const plans = ideas.filter((i) => i.planned_on === day)
        const free = Math.max(0, PER_DAY - posts.length)
        const hidden = Math.max(0, posts.length - PER_DAY) + Math.max(0, plans.length - free)
        const label = `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`
        return (
          <li key={day} className="group/day relative flex min-h-44 min-w-0 flex-col">
            <div className={cn('border-b px-2.5 py-2', index === 0 && 'bg-accent/10')}>
              <span className="min-w-0 leading-tight">
                <span className={cn('block truncate text-micro font-medium text-muted', index === 0 && 'text-accent-soft')}>{index === 0 ? 'Hôm nay' : dayName.format(new Date(`${day}T00:00:00Z`))}</span>
                <span className="block text-sm font-semibold tabular-nums">{label}</span>
              </span>
              <IconButton
                label={`Lên lịch ngày ${label}`}
                icon={Plus}
                className="absolute right-1.5 top-2.5 h-7 w-7 bg-panel opacity-0 transition-opacity focus-visible:opacity-100 group-hover/day:opacity-100"
                onClick={() => quick.schedule(index === 0 && now > `${day}T18:30` ? addMinutes(now, 60) : `${day}T19:00`)}
              />
            </div>
            <ul className="flex-1 space-y-1.5 p-1.5">
              {posts.slice(0, PER_DAY).map((job) => <li key={job.id}><Post job={job} time={toWall(job.scheduled_at!, zone).slice(11)} /></li>)}
              {plans.slice(0, free).map((plan) => (
                <li key={plan.id}>
                  <button type="button" onClick={() => setIdea(plan)} title={`Ý tưởng dự kiến: ${plan.title}`} className="flex w-full items-start text-left gap-1.5 rounded-lg border border-dashed border-line-strong px-2 py-1.5 text-xs text-muted transition-colors hover:border-accent-soft hover:text-ink">
                    <Lightbulb size={12} className="mt-0.5 shrink-0" aria-label="Ý tưởng dự kiến" />
                    <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{plan.title}</span>
                  </button>
                </li>
              ))}
              {hidden > 0 && <li><Link to="/calendar" className="block rounded px-1.5 py-0.5 text-xs text-muted hover:text-ink hover:underline">Thêm {hidden} mục</Link></li>}
            </ul>
          </li>
        )
      })}
    </ol>
    {idea && <Suspense><IdeaDialog key={idea.id} idea={idea} onClose={() => setIdea(null)} /></Suspense>}
    </>
  )
}

function Post({ job, time }: { job: Job; time: string }) {
  const { label, tone, icon: Icon } = statusInfo(job.status)
  const title = job.title || 'Chưa có tiêu đề'
  return (
    <Link to={`/queue?status=all&job=${job.id}`} title={`${time} ${title}, ${job.page_name}, ${label}`} className={cn('block overflow-hidden rounded-lg border-l-[3px] p-1.5 transition-[filter] hover:brightness-110', eventTint[tone])}>
      <span className="flex items-center gap-1 text-micro font-medium tabular-nums">
        <PlatformIcon platform={job.platform} className="h-3.5 w-3.5" />
        {time}
        <Icon size={12} className={cn('ml-auto shrink-0', tones[tone])} aria-label={label} />
      </span>
      <span className="mt-1 flex gap-1.5">
        <VideoThumb id={job.video_id} fit="cover" className="h-9 w-[1.625rem] rounded" />
        <span className="line-clamp-2 min-w-0 text-xs font-medium leading-snug [overflow-wrap:anywhere]">{title}</span>
      </span>
    </Link>
  )
}

function Upcoming({ jobs }: { jobs: Job[] }) {
  const { at } = useZone()
  const navigate = useNavigate()
  const { menu } = useJobActions((id) => void navigate(`/queue?status=all&job=${id}`))
  if (!jobs.length) return <p className="px-5 py-6 text-muted">Không có bài nào đang chờ tới giờ.</p>
  return (
    <ul className="divide-y">
      {jobs.map((job) => (
        <li key={job.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3 pl-4 pr-3 sm:flex max-sm:[&>button]:col-start-3 max-sm:[&>button]:row-start-1">
          <VideoThumb id={job.video_id} fit="cover" className="h-14 w-10" />
          <div className="min-w-0 flex-1">
            <Link to={`/queue?status=all&job=${job.id}`} className="block truncate font-medium hover:underline">{job.title || 'Chưa có tiêu đề'}</Link>
            <p className="mt-0.5 flex items-center gap-1.5 text-support text-muted"><PlatformIcon platform={job.platform} /><span className="truncate">{job.page_name}</span></p>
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
  )
}
