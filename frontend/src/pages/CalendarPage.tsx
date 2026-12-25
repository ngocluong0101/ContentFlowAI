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
import { ListPlus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ErrorState, PageHeader, Panel } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { AccountFilter, BulkScheduleDialog, JobDialog } from '@/features/jobs/dialogs'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { JOB_STATUSES, statusInfo } from '@/lib/labels'
import { toWall, wallToIso } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Job, Paged } from '@/types'

const MOVABLE = ['draft', 'scheduled', 'missed', 'failed', 'needs_review']
const DOT: Record<string, string> = { neutral: 'bg-muted', accent: 'bg-accent', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', info: 'bg-info' }

export default function CalendarPage() {
  const { zone, at } = useZone()
  const [range, setRange] = useState<{ start: string; end: string } | null>(null)
  const [account, setAccount] = useState('')
  const [status, setStatus] = useState('')
  const [jobId, setJobId] = useState<number | null>(null)
  const [bulk, setBulk] = useState(false)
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

  return (
    <>
      <PageHeader title="Lịch đăng bài" note={`Giờ hiển thị theo múi giờ ${zone}. Kéo bài sang ô khác để đổi giờ.`} actions={<Button variant="primary" icon={ListPlus} onClick={() => setBulk(true)}>Lên lịch hàng loạt</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <AccountFilter value={account} onChange={setAccount} />
        <Select aria-label="Trạng thái" className="w-52" value={status} onChange={(e) => setStatus(e.target.value)} options={[['', 'Mọi trạng thái'], ...JOB_STATUSES.map((s) => [s, statusInfo(s).label] as [string, string])]} />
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
            height="calc(100vh - 17rem)"
            scrollTime="07:00:00"
            allDaySlot={false}
            slotDuration="00:30:00"
            displayEventEnd={false}
            defaultTimedEventDuration="00:30"
            forceEventDuration
            eventDurationEditable={false}
            dayMaxEvents={4}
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
            eventClick={(info) => setJobId(Number(info.event.id))}
            eventDrop={drop}
            eventContent={({ event, timeText, view }) => {
              const job = event.extendedProps.job as Job
              const { label, tone } = statusInfo(job.status)
              return (
                <span className="flex min-w-0 items-center gap-1.5 overflow-hidden" title={`${timeText} ${job.title}, ${job.page_name}, ${label}`}>
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT[tone])} />
                  {view.type !== 'listWeek' && <span className="shrink-0 tabular-nums text-muted">{timeText}</span>}
                  <span className="truncate">{event.title}</span>
                  {view.type === 'listWeek' && <span className="ml-auto hidden whitespace-nowrap text-muted sm:inline">{job.page_name}, {label}</span>}
                </span>
              )
            }}
          />
        </Panel>
      )}
      {jobId && <JobDialog jobId={jobId} onClose={() => setJobId(null)} />}
      {bulk && <BulkScheduleDialog onClose={() => setBulk(false)} />}
    </>
  )
}
