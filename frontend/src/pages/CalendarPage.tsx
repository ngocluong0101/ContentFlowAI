/**
 * FullCalendar has no timezone plugin here, so it is fed wall-clock strings and told they are UTC.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import viLocale from '@fullcalendar/core/locales/vi'
import type { EventDropArg } from '@fullcalendar/core'
import dayGrid from '@fullcalendar/daygrid'
import interaction from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'
import FullCalendar from '@fullcalendar/react'
import timeGrid from '@fullcalendar/timegrid'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarPlus, Lightbulb } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { ErrorState, Notice, PageHeader, Panel, StatusBadge, eventTint, tones } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { AccountFilter, JobDialog, PlatformFilter } from '@/features/jobs/dialogs'
import { useQuick } from '@/features/quick/QuickActions'
import { IdeaDialog } from '@/features/research/IdeaDialog'
import { useIdeas } from '@/features/research/shared'
import { useAction, useSettings, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { JOB_STATUSES, statusInfo } from '@/lib/labels'
import { addMinutes, toWall, wallToIso } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Job, Paged } from '@/types'
import type { Idea } from '@/types/centers'

const LEGEND = ['scheduled', 'remote_scheduled', 'platform_processing', 'published', 'needs_review', 'failed']
const MOVABLE = ['draft', 'scheduled', 'missed', 'failed', 'needs_review']

/** Waiting posts that follow another one on the same account within the minimum gap. */
function tooClose(jobs: Job[], gap: number): Job[] {
  const last: Record<number, number> = {}
  return jobs
    .filter((j) => j.scheduled_at && ['draft', 'scheduled', 'remote_scheduled'].includes(j.status))
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!))
    .filter((job) => {
      const when = Date.parse(job.scheduled_at!)
      const close = job.account_id in last && when - last[job.account_id] < gap * 60_000
      last[job.account_id] = when
      return close
    })
}

export default function CalendarPage() {
  const { zone, at } = useZone()
  const [range, setRange] = useState<{ start: string; end: string } | null>(null)
  const [account, setAccount] = useState('')
  const [platform, setPlatform] = useState('')
  const [status, setStatus] = useState('')
  const settings = useSettings().data?.values
  const [jobId, setJobId] = useState<number | null>(null)
  const [idea, setIdea] = useState<Idea | null>(null)
  const planned = useIdeas({ since: range?.start.slice(0, 10) ?? '', until: range?.end.slice(0, 10) ?? '', account_id: account }).data?.items.filter((i) => i.planned_on && !['scheduled', 'published', 'measured'].includes(i.stage) && (!platform || i.platform.startsWith(platform))) ?? []
  const showIdeas = range !== null && !status && planned.length > 0
  const plan = useAction(({ id, planned_on }: { id: number; planned_on: string }) => api.patch(`/ideas/${id}`, { planned_on }), { success: 'Đã đổi ngày dự kiến.', refresh: ['ideas'] })
  const quick = useQuick()
  const query = useQuery({
    queryKey: ['jobs', 'calendar', range, account, platform, status, zone],
    queryFn: () => api.get<Paged<Job>>('/jobs', { since: wallToIso(range!.start, zone), until: wallToIso(range!.end, zone), account_id: account, platform, status: status || JOB_STATUSES.filter((s) => s !== 'cancelled').join(','), page_size: 500 }),
    enabled: range !== null,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })
  const move = useAction(({ id, when }: { id: number; when: string }) => api.post<Job>(`/jobs/${id}/reschedule`, { scheduled_at: when }), {
    success: (job) => `Đã chuyển sang ${at(job.scheduled_at)}.`,
    refresh: ['jobs', 'dashboard'],
  })
  const drop = (info: EventDropArg) => {
    const moved = info.event.extendedProps.idea as Idea | undefined
    // A plan has a day, a post has a time. One never turns into the other by dragging.
    if (moved ? !info.event.allDay : info.event.allDay && info.view.type !== 'dayGridMonth') return info.revert()
    if (moved) return plan.mutate({ id: moved.id, planned_on: info.event.startStr.slice(0, 10) }, { onError: () => info.revert() })
    move.mutate({ id: Number(info.event.id), when: wallToIso(info.event.start!.toISOString(), zone) }, { onError: () => info.revert() })
  }

  /** Month cells carry no time, so they start at 19:00; anything already past starts an hour from now. */
  const pick = (date: string, allDay: boolean) => {
    const now = toWall(new Date(), zone)
    const wall = allDay ? `${date.slice(0, 10)}T19:00` : date.slice(0, 16)
    if (wall > now) quick.schedule(wall)
    else if (date.slice(0, 10) === now.slice(0, 10)) quick.schedule(addMinutes(now, 60))
  }

  const gap = settings?.safety_min_gap_minutes ?? 0
  const close = tooClose(query.data?.items ?? [], gap)

  return (
    <>
      <PageHeader title="Lịch đăng bài" note={`Múi giờ ${zone}. Chọn ô trống để hẹn giờ đăng. Kéo bài để đổi giờ.`} actions={<Button variant="primary" icon={CalendarPlus} onClick={() => quick.schedule()}>Lên lịch đăng</Button>} />
      <div className="filter-bar" role="group" aria-label="Lọc lịch">
        <PlatformFilter value={platform} onChange={(v) => (setPlatform(v), setAccount(''))} />
        <AccountFilter platform={platform} value={account} onChange={setAccount} />
        <Select
          aria-label="Trạng thái bài đăng"
          className="w-full sm:w-60"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={[
            ['', 'Tất cả trừ bài đã hủy'],
            ...JOB_STATUSES.map((s): [string, string] => [s, statusInfo(s).label]),
          ]}
        />
      </div>
      {close.length > 0 && (
        <div className="mb-4">
          <Notice tone="warn" title={`${close.length} bài quá sát bài trước trên cùng tài khoản`}>
            <p>Khoảng cách tối thiểu đang đặt là {gap} phút. {close.slice(0, 3).map((job, i) => <span key={job.id}>{i > 0 && ', '}<button type="button" className="underline" onClick={() => setJobId(job.id)}>{job.title || 'Chưa có tiêu đề'} ({at(job.scheduled_at)})</button></span>)}</p>
          </Notice>
        </div>
      )}
      {query.error && !query.data ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Panel>
          <FullCalendar
            plugins={[dayGrid, timeGrid, listPlugin, interaction]}
            locale={viLocale}
            timeZone="UTC"
            now={() => `${toWall(new Date(), zone)}:00Z`}
            nowIndicator
            initialView={window.innerWidth < 768 ? 'listWeek' : 'timeGridWeek'}
            headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek,dayGridMonth,listWeek' }}
            buttonText={{ today: 'Hôm nay', day: 'Ngày', week: 'Tuần', month: 'Tháng', list: 'Danh sách' }}
            height="max(34rem, calc(100vh - 23rem))"
            scrollTime="07:00:00"
            allDaySlot={showIdeas}
            allDayText="Ý tưởng"
            slotDuration="00:30:00"
            displayEventEnd={false}
            defaultTimedEventDuration="01:00"
            slotEventOverlap={false}
            forceEventDuration
            eventDurationEditable={false}
            dayMaxEvents={3}
            noEventsContent="Không có bài nào trong khoảng này"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            datesSet={(info) => setRange({ start: info.start.toISOString(), end: info.end.toISOString() })}
            events={[...(showIdeas ? planned : []).map((i) => ({ id: `idea-${i.id}`, title: i.title, start: i.planned_on!, allDay: true, startEditable: true, extendedProps: { idea: i } })), ...(query.data?.items ?? []).filter((j) => j.scheduled_at).map((job) => ({
              id: String(job.id),
              title: job.title || 'Chưa có tiêu đề',
              start: `${toWall(job.scheduled_at!, zone)}:00Z`,
              startEditable: MOVABLE.includes(job.status),
              extendedProps: { job },
            }))]}
            dateClick={(info) => pick(info.dateStr, info.allDay)}
            eventClick={(info) => (info.event.extendedProps.idea ? setIdea(info.event.extendedProps.idea as Idea) : setJobId(Number(info.event.id)))}
            eventDrop={drop}
            eventContent={({ event, timeText, view }) => {
              if (event.extendedProps.idea) return <span className="flex min-w-0 items-center gap-1.5 overflow-hidden rounded-md border border-dashed border-muted/60 bg-panel px-1.5 py-1" title={`Ý tưởng: ${event.title}`}><Lightbulb size={12} className="shrink-0 text-muted" aria-label="Ý tưởng" /><span className="truncate">{event.title}</span></span>
              const job = event.extendedProps.job as Job
              const { label, tone, icon: Icon } = statusInfo(job.status)
              const keeper = job.status === 'remote_scheduled' || job.mode === 'native' ? ', YouTube tự đăng' : ''
              const title = `${timeText} ${event.title}, ${job.page_name}, ${label}${keeper}`
              if (view.type === 'listWeek')
                return (
                  <span className="flex min-w-0 items-center gap-3" title={title}>
                    <VideoThumb id={job.video_id} fit="cover" className="h-10 w-7" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{event.title}</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted"><PlatformIcon platform={job.platform} /> {job.page_name}{keeper}</span>
                    </span>
                    <StatusBadge status={job.status} className="hidden sm:inline-flex" />
                    <Icon size={16} className={cn('sm:hidden', tones[tone])} aria-label={label} />
                  </span>
                )
              const month = view.type === 'dayGridMonth'
              return (
                <span className={cn('flex h-full min-w-0 gap-1.5 overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 [container-type:inline-size]', eventTint[tone], month && 'items-center')} title={title}>
                  <VideoThumb id={job.video_id} fit="cover" className={cn('rounded', month ? 'h-6 w-[1.125rem]' : 'hidden h-9 w-[1.625rem] [@container_(min-width:7rem)]:flex')} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-micro tabular-nums text-muted"><PlatformIcon platform={job.platform} className="h-3.5 w-3.5" /><Icon size={11} className={cn('shrink-0', tones[tone])} aria-label={label} /><span className="truncate">{timeText}</span></span>
                    <span className={cn('block font-medium leading-tight', month ? 'truncate' : 'line-clamp-2')}>{event.title}</span>
                  </span>
                </span>
              )
            }}
          />
          <ul aria-label="Chú thích màu" className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t pt-4 text-xs text-muted">
            {LEGEND.map((s) => {
              const { label, tone, icon: Icon } = statusInfo(s)
              return <li key={s} className="flex items-center gap-1.5"><Icon size={13} className={tones[tone]} aria-hidden />{label}</li>
            })}
            <li className="flex items-center gap-1.5"><Lightbulb size={13} aria-hidden />Viền đứt: ý tưởng dự kiến, chưa phải lịch đăng</li>
          </ul>
        </Panel>
      )}
      {idea && <IdeaDialog key={idea.id} idea={idea} onClose={() => setIdea(null)} />}
      {jobId && <JobDialog jobId={jobId} onClose={() => setJobId(null)} />}
    </>
  )
}
