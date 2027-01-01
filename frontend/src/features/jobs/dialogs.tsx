/** Publish now, schedule, bulk schedule and job details. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowRight, Ban, CalendarClock, CircleCheck, CircleX, Clapperboard, Copy, ExternalLink, Pause, Play, RotateCw, Send } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { VideoThumb } from '@/components/VideoThumb'
import { Button } from '@/components/ui/button'
import { EmptyState, Notice, Progress, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { Checkbox, Field, Input, Segmented, Select } from '@/components/ui/form'
import { Dialog, Drawer, useConfirm } from '@/components/ui/overlay'
import { useAccounts, useAction, useHealth, useSettings, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { LinkUploadedVideo, RemoteActions, isRemote } from '@/features/publishing/RemoteActions'
import { PLATFORM_NAMES, PRIVACY, shownStatus } from '@/lib/labels'
import { addMinutes, formatDateTime, nextSlots, toWall, wallToIso } from '@/lib/time'
import { CLOSED } from './useJobActions'
import type { Attempt, Content, ContentRow, Job, Paged, Preflight } from '@/types'

const REFRESH = ['jobs', 'job', 'content', 'video', 'videos', 'dashboard', 'manual-tasks', 'youtube-quota']

/** Native: the platform publishes at the hour. Schedule: this machine does. */
type Mode = 'schedule' | 'native'
const MODES: { value: Mode; label: string }[] = [{ value: 'native', label: 'YouTube tự đăng' }, { value: 'schedule', label: 'Máy này đăng' }]
const privacyOf = (content: Content, id: number) => content.page_overrides[id]?.youtube?.privacy ?? 'private'

export function PostPreviews({ content, accountIds }: { content: Content; accountIds?: number[] }) {
  const shown = content.previews.filter((p) => !accountIds || p.account_id === null || accountIds.includes(p.account_id))
  return (
    <div className="space-y-3">
      {shown.map((preview) => (
        <article key={preview.account_id ?? 0} className="rounded-xl border bg-canvas p-4">
          <p className="mb-3 flex items-center gap-2 text-support font-medium">{preview.page_name ? <><PlatformIcon platform={preview.platform} />{preview.page_name}{preview.platform === 'youtube' && preview.account_id && <span className="ml-auto font-normal text-muted">{PRIVACY[privacyOf(content, preview.account_id)].label}</span>}</> : <span className="text-muted">Chưa chọn nơi đăng</span>}</p>
          {preview.title && <p className="mb-1 font-semibold">{preview.title}</p>}
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{preview.text || <span className="text-muted">Chưa có nội dung</span>}</p>
          {preview.issues.length > 0 && <ul className="mt-3 space-y-1.5 border-t pt-3 text-support">{preview.issues.map((i) => <li key={i.message} className={i.level === 'error' ? 'text-bad' : 'text-warn'}>{i.message}</li>)}</ul>}
        </article>
      ))}
      {content.comment_preview && (
        <article className="rounded-xl border border-dashed border-line-strong bg-canvas p-4">
          <p className="mb-2 text-xs text-muted">Bình luận Affiliate, gửi một lần sau khi đăng</p>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{content.comment_preview}</p>
        </article>
      )}
    </div>
  )
}

function RuntimeWarnings() {
  const health = useHealth().data
  if (!health) return null
  return (
    <>
      {!health.worker.ok && <Notice tone="warn" title="Worker chưa chạy">Bài sẽ nằm trong hàng đợi. Nếu worker chạy lại quá trễ, bài chuyển sang Lỡ lịch để bạn quyết định.</Notice>}
      {health.publishing_paused && <Notice tone="warn" title="Đang tạm dừng toàn bộ hoạt động đăng">Bài chỉ được gửi sau khi bạn bấm Tiếp tục đăng bài.</Notice>}
    </>
  )
}

function PageChoice({ content, chosen, onChange }: { content: Content; chosen: number[]; onChange: (ids: number[]) => void }) {
  const accounts = useAccounts().data?.items ?? []
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-support font-medium text-muted">Nơi đăng</legend>
      {content.target_account_ids.map((id) => {
        const account = accounts.find((a) => a.id === id)
        return (
          <div key={id} className="flex items-start gap-2">
          <Checkbox
            className="min-w-0 flex-1"
            label={account?.name ?? `Tài khoản ${id}`}
            hint={account && account.status !== 'connected' ? account.last_error || 'Tài khoản chưa sẵn sàng' : account?.platform === 'youtube' ? `Hiển thị: ${PRIVACY[privacyOf(content, id)].label}` : undefined}
            checked={chosen.includes(id)}
            onChange={(on) => onChange(on ? [...chosen, id] : chosen.filter((x) => x !== id))}
          />
          {account && <PlatformIcon platform={account.platform} className="mt-0.5" />}
          </div>
        )
      })}
    </fieldset>
  )
}

export function PublishNowDialog({ content, onClose }: { content: Content; onClose: () => void }) {
  const [chosen, setChosen] = useState(content.target_account_ids)
  const [repost, setRepost] = useState(false)
  const safety = useSettings().data?.values.safety_mode ?? true
  const publish = useAction(
    () => api.post<Job[]>('/publishing/now', { content_id: content.id, account_ids: chosen, confirm: true, allow_repost: repost }),
    { success: (jobs) => `Đã đưa ${jobs.length} bài vào hàng gửi.`, refresh: REFRESH, onDone: onClose },
  )
  return (
    <Dialog
      open
      onClose={onClose}
      title="Đăng ngay"
      description="Bài được gửi ngay sau khi bạn xác nhận. Ứng dụng không thể thu hồi bài đã đăng. Trên Facebook bài luôn công khai, trên YouTube theo chế độ hiển thị bạn đã chọn."
      footer={
        <>
          <Button onClick={onClose}>Quay lại</Button>
          <Button variant="primary" icon={Send} disabled={!chosen.length} loading={publish.isPending} onClick={() => publish.mutate(undefined)}>Đăng lên {chosen.length} nơi</Button>
        </>
      }
    >
      <div className="space-y-4">
        <RuntimeWarnings />
        <PageChoice content={content} chosen={chosen} onChange={setChosen} />
        {!safety && <Checkbox label="Cho phép đăng lại" hint="Chỉ chọn khi bạn muốn video này xuất hiện thêm lần nữa trên cùng tài khoản" checked={repost} onChange={setRepost} />}
        <DryRun content={content} accountIds={chosen} repost={repost} />
        <PostPreviews content={content} accountIds={chosen} />
      </div>
    </Dialog>
  )
}

/** Every check of a real post, without queueing anything or contacting the platform. */
function DryRun({ content, accountIds, repost, when, native = [] }: { content: Content; accountIds: number[]; repost: boolean; when?: string; native?: number[] }) {
  const run = useQuery({
    queryKey: ['preflight', content.id, content.revision, accountIds, when, repost, native],
    queryFn: () => Promise.all(accountIds.map((account_id) => api.post<Preflight>('/jobs/preflight', { content_id: content.id, account_id, scheduled_at: when ?? null, allow_repost: repost, native: native.includes(account_id) }))),
    enabled: accountIds.length > 0 && when !== '',
    placeholderData: keepPreviousData,
    staleTime: 0,
  })
  if (!accountIds.length || when === '') return null
  if (run.error) return <Notice tone="bad">{run.error.message}</Notice>
  if (!run.data) return <RowsSkeleton rows={1} />
  return (
    <section aria-label="Kiểm tra trước khi đăng" className="space-y-3 rounded-xl border p-4">
      {run.data.map((page) => {
        const failed = page.checks.filter((c) => !c.ok)
        return (
          <div key={page.page_id}>
            <p className="flex items-start gap-2 font-medium">
              {page.ok ? <CircleCheck size={17} className="mt-0.5 shrink-0 text-good" /> : <CircleX size={17} className="mt-0.5 shrink-0 text-bad" />}
              <span className="min-w-0">{page.page_name} <span className="font-normal text-muted">(ID {page.page_id})</span>: {page.ok ? `đạt ${page.checks.length} mục kiểm tra` : `chưa đạt ${failed.length} mục`}</span>
            </p>
            {failed.length > 0 && <ul className="mt-2 space-y-2 pl-6 text-support">{failed.map((c) => <li key={c.id}><span className="font-medium">{c.label}.</span> {c.message} <span className="text-muted">{c.hint}</span></li>)}</ul>}
          </div>
        )
      })}
    </section>
  )
}

/** Date and time in the configured timezone, plus the next reusable slots. */
export function TimeField({ value, onChange }: { value: string; onChange: (wall: string) => void }) {
  const { zone } = useZone()
  const slots = useSettings().data?.values.posting_slots ?? []
  const upcoming = slots
    .flatMap((slot) => nextSlots(slot, new Date(), zone, 2).map((wall) => ({ wall, name: slot.name })))
    .sort((a, b) => a.wall.localeCompare(b.wall))
    .slice(0, 6)
  return (
    <div className="space-y-2">
      <Field label="Thời điểm đăng" hint={`Theo múi giờ ${zone}`}>
        <Input type="datetime-local" className="max-w-xs" value={value} min={toWall(new Date(), zone)} onChange={(e) => onChange(e.target.value)} />
      </Field>
      {upcoming.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {upcoming.map(({ wall, name }) => (
            <Button key={wall + name} size="sm" onClick={() => onChange(wall)}>{name}: {formatDateTime(wallToIso(wall, zone), zone)}</Button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ScheduleDialog({ content, onClose }: { content: Content; onClose: () => void }) {
  const { zone } = useZone()
  const [chosen, setChosen] = useState(content.target_account_ids)
  const [wall, setWall] = useState(() => addMinutes(toWall(new Date(), zone), 60))
  const [draft, setDraft] = useState(false)
  const youtube = (useAccounts().data?.items ?? []).filter((a) => a.platform === 'youtube' && chosen.includes(a.id))
  const [modes, setModes] = useState<Record<number, Mode>>({})
  const modeOf = (id: number): Mode => (!youtube.some((a) => a.id === id) ? 'schedule' : (modes[id] ?? (privacyOf(content, id) === 'public' ? 'native' : 'schedule')))
  const native = draft ? [] : chosen.filter((id) => modeOf(id) === 'native')
  const [repost, setRepost] = useState(false)
  const safety = useSettings().data?.values.safety_mode ?? true
  const save = useAction(
    () =>
      api.post<Job[]>('/jobs/schedule-bulk', {
        confirm: true,
        items: chosen.map((account_id) => ({ content_id: content.id, account_id, mode: draft ? 'draft' : modeOf(account_id), scheduled_at: wallToIso(wall, zone), allow_repost: repost })),
      }),
    { success: (jobs) => (draft ? `Đã lưu ${jobs.length} lịch nháp.` : `Đã lên lịch ${jobs.length} bài.`), refresh: REFRESH, onDone: onClose },
  )
  return (
    <Dialog
      open
      onClose={onClose}
      title="Lên lịch đăng"
      footer={
        <>
          <Button onClick={onClose}>Quay lại</Button>
          <Button variant="primary" icon={CalendarClock} disabled={!chosen.length || !wall} loading={save.isPending} onClick={() => save.mutate(undefined)}>{draft ? 'Lưu lịch nháp' : `Lên lịch cho ${chosen.length} nơi`}</Button>
        </>
      }
    >
      <div className="space-y-5">
        <RuntimeWarnings />
        <TimeField value={wall} onChange={setWall} />
        <PageChoice content={content} chosen={chosen} onChange={setChosen} />
        {!draft && youtube.map((account) => (
          <div key={account.id} className="space-y-2">
            <p className="text-support font-medium text-muted">Ai giữ lịch cho {account.name}</p>
            <Segmented label={`Ai giữ lịch cho ${account.name}`} value={modeOf(account.id)} onChange={(mode) => setModes({ ...modes, [account.id]: mode })} options={MODES} />
            <p className="text-support text-muted">{modeOf(account.id) === 'native' ? 'Video được tải lên ngay ở chế độ Riêng tư, rồi YouTube tự chuyển sang Công khai đúng giờ.' : `Video chỉ được tải lên khi tới giờ, với chế độ ${PRIVACY[privacyOf(content, account.id)].label}.`}</p>
          </div>
        ))}
        <Checkbox label="Chỉ lưu lịch nháp" hint="Bài nháp nằm trên lịch nhưng không được đăng cho tới khi bạn kích hoạt" checked={draft} onChange={setDraft} />
        {!safety && <Checkbox label="Cho phép đăng lại" checked={repost} onChange={setRepost} />}
        {native.length < chosen.length ? <Notice>Máy tính phải bật và ứng dụng phải đang chạy vào giờ đăng{native.length > 0 && ' của các bài do máy này đăng'}.</Notice> : native.length > 0 && <Notice>Giữ máy bật cho tới khi bài chuyển sang Đã hẹn trên YouTube. Sau đó có thể tắt máy.</Notice>}
        <DryRun content={content} accountIds={chosen} repost={repost} when={wall && wallToIso(wall, zone)} native={native} />
        <PostPreviews content={content} accountIds={chosen} />
      </div>
    </Dialog>
  )
}

interface BulkRow {
  content_id: number
  account_id: number
  title: string
  wall: string
  mode: Mode
}

/** Two steps: choose content and spacing, then review the whole queue before confirming. */
export function BulkScheduleDialog({ start: wanted, onClose }: { start?: string; onClose: () => void }) {
  const { zone, at } = useZone()
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected') ?? []
  const approved = useQuery({ queryKey: ['content', 'approved'], queryFn: () => api.get<Paged<ContentRow>>('/content', { status: 'approved', page_size: 100 }) }).data?.items
  const [chosen, setChosen] = useState<number[]>([])
  const [start, setStart] = useState(() => wanted ?? addMinutes(toWall(new Date(), zone), 60))
  const [gap, setGap] = useState(240)
  const [rows, setRows] = useState<BulkRow[] | null>(null)
  const pageName = (id: number) => accounts.find((a) => a.id === id)?.name ?? `Tài khoản ${id}`
  const platformOf = (id: number) => accounts.find((a) => a.id === id)?.platform ?? ''
  const build = () => {
    const list = chosen.map((id) => approved!.find((c) => c.id === id)!)
    setRows(list.flatMap((c, i) => c.target_account_ids.map((account_id) => ({ content_id: c.id, account_id, title: c.title || c.video_name, wall: addMinutes(start, i * gap), mode: 'schedule' as const }))))
  }
  const save = useAction(
    () => api.post<Job[]>('/jobs/schedule-bulk', { confirm: true, items: rows!.map((r) => ({ content_id: r.content_id, account_id: r.account_id, mode: r.mode, scheduled_at: wallToIso(r.wall, zone) })) }),
    { success: (jobs) => `Đã lên lịch ${jobs.length} bài.`, refresh: REFRESH, onDone: onClose },
  )
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={rows ? 'Xem lại hàng đợi trước khi xác nhận' : 'Lên lịch hàng loạt'}
      description={rows ? 'Nếu một bài không hợp lệ, cả danh sách không được lưu.' : 'Chỉ hiện nội dung đã duyệt.'}
      footer={
        rows ? (
          <>
            <Button onClick={() => setRows(null)}>Quay lại</Button>
            <Button variant="primary" loading={save.isPending} disabled={!rows.length || rows.some((r) => !r.wall)} onClick={() => save.mutate(undefined)}>Xác nhận {rows.length} bài</Button>
          </>
        ) : (
          <Button variant="primary" disabled={!chosen.length || !start} onClick={build}>Xem trước <ArrowRight size={15} /></Button>
        )
      }
    >
      {rows ? (
        <ul className="divide-y rounded-lg border">
          {rows.map((row, index) => (
            <li key={`${row.content_id}-${row.account_id}`} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <span className="w-6 text-right tabular-nums text-muted">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate">{row.title}</p>
                <p className="flex items-center gap-1.5 text-xs text-muted"><PlatformIcon platform={platformOf(row.account_id)} /> {pageName(row.account_id)}, {row.wall ? at(wallToIso(row.wall, zone)) : 'chưa có giờ'}</p>
              </div>
              {platformOf(row.account_id) === 'youtube' && <Select aria-label={`Ai giữ lịch bài ${index + 1}`} className="w-44" value={row.mode} onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, mode: e.target.value as Mode } : r)))} options={MODES.map((m): [string, string] => [m.value, m.label])} />}
              <Input type="datetime-local" aria-label={`Giờ đăng bài ${index + 1}`} className="w-52" value={row.wall} onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, wall: e.target.value } : r)))} />
            </li>
          ))}
        </ul>
      ) : !approved ? (
        <RowsSkeleton rows={3} />
      ) : !approved.length ? (
        <EmptyState icon={CalendarClock} title="Chưa có nội dung nào được duyệt">Mở video trong Studio, soạn nội dung và bấm Duyệt.</EmptyState>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start gap-4">
            <TimeField value={start} onChange={setStart} />
            <Field label="Cách nhau (phút)" className="w-36"><Input type="number" min={0} value={gap} onChange={(e) => setGap(Number(e.target.value))} /></Field>
          </div>
          <div className="space-y-2.5">
            {approved.map((c) => (
              <Checkbox
                key={c.id}
                label={c.title || c.video_name}
                hint={c.target_account_ids.length ? c.target_account_ids.map(pageName).join(', ') : 'Chưa chọn nơi đăng trong Studio'}
                disabled={!c.target_account_ids.length}
                checked={chosen.includes(c.id)}
                onChange={(on) => setChosen(on ? [...chosen, c.id] : chosen.filter((id) => id !== c.id))}
              />
            ))}
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function JobDialog({ jobId, onClose }: { jobId: number; onClose: () => void }) {
  const { zone, at } = useZone()
  const confirm = useConfirm()
  const { data, error } = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => api.get<{ job: Job; attempts: Attempt[] }>(`/jobs/${jobId}`),
    refetchInterval: 4000,
  })
  const [wall, setWall] = useState<string | null>(null)
  const act = useAction(({ path, body }: { path: string; body?: unknown }) => api.post(`/jobs/${jobId}/${path}`, body ?? {}), { success: 'Đã cập nhật.', refresh: REFRESH, onDone: () => setWall(null) })
  const job = data?.job
  if (!job) return <Drawer open onClose={onClose} title="Chi tiết bài">{error ? <Notice tone="bad">{error.message}</Notice> : <RowsSkeleton rows={3} />}</Drawer>

  const unknown = job.error_code === 'outcome_unknown' && job.platform === 'youtube'
  const movable = ['draft', 'scheduled', 'failed', 'missed', 'needs_review', 'cancelled'].includes(job.status) && !unknown
  const cancel = async () => {
    const ok = await confirm({ title: 'Hủy bài này?', body: `${job.title || 'Bài chưa có tiêu đề'} trên ${job.page_name}. Video và nội dung vẫn được giữ.`, action: 'Hủy bài', danger: true })
    if (ok) act.mutate({ path: 'cancel' })
  }
  const retryComment = async () => {
    const unsure = job.comment_status === 'unknown'
    const ok = !unsure || (await confirm({ title: 'Bạn đã mở bài và không thấy bình luận?', body: 'Lần gửi trước không rõ kết quả. Gửi lại khi bình luận đã tồn tại sẽ tạo bình luận trùng.', action: 'Đã kiểm tra, gửi lại' }))
    if (ok) act.mutate({ path: 'comment/retry', body: { checked: unsure } })
  }
  return (
    <Drawer open onClose={onClose} title={job.title || 'Bài chưa có tiêu đề'} description={job.page_name}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <VideoThumb id={job.video_id} fit="cover" className="h-16 w-12 rounded-lg" />
          <StatusBadge status={shownStatus(job)} />
          <span>{job.published_at ? `${job.status === 'uploaded_private' ? 'Tải lên' : 'Đăng'} lúc ${at(job.published_at)}` : job.scheduled_at ? `Hẹn ${at(job.scheduled_at)}` : isRemote(job) ? 'Chưa có giờ công khai' : 'Chưa có giờ'}</span>
          {job.next_attempt_at && job.status === 'scheduled' && job.attempts > 0 && <span className="text-muted">Thử lại lúc {at(job.next_attempt_at)}</span>}
        </div>
        {job.platform === 'youtube' && job.mode === 'native' && job.status === 'scheduled' && <p className="text-muted">Đang chờ tải lên. YouTube chỉ giữ lịch sau khi tải xong.</p>}
        {job.status === 'uploading' && <Progress value={job.progress} label="Tiến độ gửi" />}
        {job.error && <Notice tone={job.status === 'failed' ? 'bad' : 'warn'}>{job.error}</Notice>}
        {unknown && job.status === 'needs_review' && <LinkUploadedVideo job={job} />}
        {isRemote(job) && <RemoteActions job={job} />}
        <div className="flex flex-wrap gap-2">
          {job.permalink && <Button asChild><a href={job.permalink} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Xem trên {PLATFORM_NAMES[job.platform]}</a></Button>}
          <Button asChild><Link to={`/studio/${job.video_id}`}><Clapperboard size={15} /> Mở Studio</Link></Button>
          {job.status === 'draft' && <Button variant="primary" icon={Play} disabled={!job.scheduled_at} onClick={() => act.mutate({ path: 'activate' })}>Kích hoạt lịch</Button>}
          {['failed', 'missed', 'needs_review'].includes(job.status) && <Button variant="primary" icon={RotateCw} loading={act.isPending} onClick={() => act.mutate({ path: 'retry' })}>{unknown ? 'Kiểm tra lại với YouTube' : 'Thử lại'}</Button>}
          {job.status === 'scheduled' && <Button icon={job.paused ? Play : Pause} loading={act.isPending} onClick={() => act.mutate({ path: job.paused ? 'resume' : 'pause' })}>{job.paused ? 'Tiếp tục bài này' : 'Tạm dừng bài này'}</Button>}
          {movable && <Button icon={CalendarClock} onClick={() => setWall(job.scheduled_at ? toWall(job.scheduled_at, zone) : addMinutes(toWall(new Date(), zone), 60))}>Đổi giờ</Button>}
          <Button icon={Copy} onClick={() => act.mutate({ path: 'duplicate', body: { scheduled_at: null } })}>Nhân bản thành nháp</Button>
          {!CLOSED.includes(job.status) && <Button variant="danger" icon={Ban} disabled={job.cancel_requested} onClick={() => void cancel()}>Hủy bài</Button>}
        </div>
        {wall !== null && (
          <div className="flex flex-wrap items-start gap-3 rounded-lg border bg-canvas/50 p-4">
            <TimeField value={wall} onChange={setWall} />
            <Button variant="primary" className="mt-6" disabled={!wall} loading={act.isPending} onClick={() => act.mutate({ path: 'reschedule', body: { scheduled_at: wallToIso(wall, zone) } })}>Lưu giờ mới</Button>
          </div>
        )}
        {job.comment_status && (
          <section className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between"><h3 className="font-semibold">Bình luận Affiliate</h3><StatusBadge status={job.comment_status} /></div>
            {job.comment_error && <p className="text-muted">{job.comment_error}</p>}
            {['failed', 'unknown'].includes(job.comment_status) && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void retryComment()}>Gửi lại bình luận</Button>
                <Button size="sm" onClick={() => act.mutate({ path: 'comment/close' })}>Tôi đã tự xử lý</Button>
              </div>
            )}
          </section>
        )}
        <section className="border-t pt-4">
          <h3 className="mb-2 font-semibold">Các lần gửi</h3>
          {data.attempts.length ? (
            <ul className="divide-y">
              {data.attempts.map((attempt) => (
                <li key={attempt.id} className="py-2.5">
                  <div className="flex flex-wrap justify-between gap-2"><span>Lần {attempt.number}, {at(attempt.created_at)}</span><StatusBadge status={attempt.outcome || 'running'} /></div>
                  {attempt.error && <p className="mt-1 text-muted [overflow-wrap:anywhere]">{attempt.error}</p>}
                  {attempt.responses.length > 0 && (
                    <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer">Phản hồi từ {PLATFORM_NAMES[job.platform]}</summary><pre className="mt-2 max-h-60 overflow-auto rounded-lg border bg-canvas p-3">{JSON.stringify(attempt.responses, null, 2)}</pre></details>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">Chưa gửi lần nào.</p>}
        </section>
      </div>
    </Drawer>
  )
}

export const AccountFilter = ({ value, onChange, platform }: { value: string; onChange: (value: string) => void; platform?: string }) => {
  const accounts = (useAccounts().data?.items ?? []).filter((a) => !platform || a.platform === platform)
  if (!accounts.length) return null
  return <Select aria-label="Tài khoản" className="w-48" value={value} onChange={(e) => onChange(e.target.value)} options={[['', 'Mọi tài khoản'], ...accounts.map((a) => [a.id, a.name] as [number, string])]} />
}

/** `manual` adds the platforms that only ever hold posts made by hand. */
export const PlatformFilter = ({ value, onChange, manual }: { value: string; onChange: (value: string) => void; manual?: boolean }) => (
  <Select aria-label="Nền tảng" className="w-40" value={value} onChange={(e) => onChange(e.target.value)} options={[['', 'Mọi nền tảng'], ...Object.entries(PLATFORM_NAMES).filter(([id]) => manual || ['facebook', 'youtube'].includes(id))]} />
)
