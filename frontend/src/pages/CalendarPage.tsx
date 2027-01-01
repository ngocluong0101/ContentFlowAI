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
import { CalendarPlus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { ErrorState, PageHeader, Panel, StatusBadge, tones } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { AccountFilter, JobDialog } from '@/features/jobs/dialogs'
import { useQuick } from '@/features/quick/QuickActions'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { JOB_STATUSES, statusInfo, type Tone } from '@/lib/labels'
import { addMinutes, toWall, wallToIso } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Job, Paged } from '@/types'

const MOVABLE = ['draft', 'scheduled', 'missed', 'failed', 'needs_review']
const TINT: Record<Tone, string> = {
  neutral: 'border-muted/60 bg-raised',
  accent: 'border-accent bg-accent/15',
  good: 'border-good bg-good/10',
  warn: 'border-warn bg-warn/10',
  bad: 'border-bad bg-bad/10',
  info: 'border-info bg-info/10',
}

export default function CalendarPage() {
  const { zone, at } = useZone()
  const [range, setRange] = useState<{ start: string; end: string } | null>(null)
  const [account, setAccount] = useState('')
  const [status, setStatus] = useState('')
  const [jobId, setJobId] = useState<number | null>(null)
  const quick = useQuick()
  const query = useQuery({
    queryKey: ['jobs', 'calendar', range, account, status, zone],
    queryFn: () => api.get<Paged<Job>>('/jobs', { since: wallToIso(range!.start, zone), until: wallToIso(range!.end, zone), account_id: account, status: status || JOB_STATUSES.filter((s) => s !== 'cancelled').join(','), page_size: 500 }),
    enabled: range !== null,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })
  const move = useAction(({ id, when }: { id: number; when: string }) => api.post<Job>(`/jobs/${id}/reschedule`, { scheduled_at: when }), {
    success: (job) => `Đã chuyển sang ${at(job.scheduled_at)}.`,
    refresh: ['jobs', 'dashboard'],
  })
  const drop = (info: EventDropArg) => move.mutate({ id: Number(info.event.id), when: wallToIso(info.event.start!.toISOString(), zone) }, { onError: () => info.revert() })

  /** Month cells carry no time, so they start at 19:00; anything already past starts an hour from now. */
  const pick = (date: string, allDay: boolean) => {
    const now = toWall(new Date(), zone)
    const wall = allDay ? `${date.slice(0, 10)}T19:00` : date.slice(0, 16)
    if (wall > now) quick.schedule(wall)
    else if (date.slice(0, 10) === now.slice(0, 10)) quick.schedule(addMinutes(now, 60))
  }

  return (
    <>
      <PageHeader title="Lịch đăng bài" note={`Múi giờ ${zone}. Chọn ô trống để hẹn giờ đăng. Kéo bài để đổi giờ.`} actions={<Button variant="primary" icon={CalendarPlus} onClick={() => quick.schedule()}>Lên lịch đăng</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Lọc lịch">
        <AccountFilter value={account} onChange={setAccount} />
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
            height="max(34rem, calc(100vh - 19rem))"
            scrollTime="07:00:00"
            allDaySlot={false}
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
            events={(query.data?.items ?? []).filter((j) => j.scheduled_at).map((job) => ({
              id: String(job.id),
              title: job.title || 'Chưa có tiêu đề',
              start: `${toWall(job.scheduled_at!, zone)}:00Z`,
              startEditable: MOVABLE.includes(job.status),
              extendedProps: { job },
            }))}
            dateClick={(info) => pick(info.dateStr, info.allDay)}
            eventClick={(info) => setJobId(Number(info.event.id))}
            eventDrop={drop}
            eventContent={({ event, timeText, view }) => {
              const job = event.extendedProps.job as Job
              const { label, tone, icon: Icon } = statusInfo(job.status)
              const title = `${timeText} ${event.title}, ${job.page_name}, ${label}`
              if (view.type === 'listWeek')
                return (
                  <span className="flex min-w-0 items-center gap-3" title={title}>
                    <VideoThumb id={job.video_id} fit="cover" className="h-10 w-7" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{event.title}</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted"><PlatformIcon platform={job.platform} /> {job.page_name}</span>
                    </span>
                    <StatusBadge status={job.status} className="hidden sm:inline-flex" />
                    <Icon size={16} className={cn('sm:hidden', tones[tone])} aria-label={label} />
                  </span>
                )
              const month = view.type === 'dayGridMonth'
              return (
                <span className={cn('flex h-full min-w-0 gap-1.5 overflow-hidden rounded-md border-l-[3px] px-1.5 py-1', TINT[tone], month && 'items-center')} title={title}>
                  <VideoThumb id={job.video_id} fit="cover" className={cn('rounded', month ? 'h-6 w-[1.125rem]' : 'hidden h-9 w-[1.625rem] xl:flex')} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-micro tabular-nums text-muted"><Icon size={11} className={cn('shrink-0', tones[tone])} aria-label={label} />{timeText}{!month && <PlatformIcon platform={job.platform} className="ml-auto h-3.5 w-3.5" />}</span>
                    <span className={cn('block font-medium leading-tight', month ? 'truncate' : 'line-clamp-2')}>{event.title}</span>
                  </span>
                </span>
              )
            }}
          />
        </Panel>
      )}
      {jobId && <JobDialog jobId={jobId} onClose={() => setJobId(null)} />}
    </>
  )
}
