/** What can be done with a video that is already on YouTube. Every change is confirmed here and by YouTube. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { CalendarClock, CalendarX2, ExternalLink, Link2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Field, Input } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { addMinutes, toWall, wallToIso } from '@/lib/time'
import type { Job } from '@/types'

const REFRESH = ['jobs', 'job', 'dashboard', 'videos', 'accounts']
export const isRemote = (job: Job) => ['remote_scheduled', 'uploaded_private'].includes(job.status)

export function RemoteActions({ job }: { job: Job }) {
  const { zone, at } = useZone()
  const confirm = useConfirm()
  const [wall, setWall] = useState<string | null>(null)
  const act = useAction(({ path, body }: { path: string; body?: unknown }) => api.post(`/jobs/${job.id}/remote/${path}`, body ?? {}), { success: 'YouTube đã xác nhận.', refresh: REFRESH, onDone: () => setWall(null) })
  const scheduled = job.status === 'remote_scheduled'
  const move = async () => {
    const when = wallToIso(wall!, zone)
    if (await confirm({ title: 'Đặt giờ công khai trên YouTube?', body: `YouTube sẽ tự chuyển video “${job.title || 'không tiêu đề'}” trên kênh ${job.page_name} sang Công khai lúc ${at(when)}.`, action: 'Đặt giờ' })) act.mutate({ path: 'schedule', body: { scheduled_at: when, confirm: true } })
  }
  const remove = async () => {
    if (await confirm({ title: 'Hủy lịch trên YouTube?', body: 'Video vẫn nằm trên kênh ở chế độ Riêng tư. Muốn xóa hẳn, hãy dùng YouTube Studio.', action: 'Hủy lịch', danger: true })) act.mutate({ path: 'unschedule', body: { confirm: true } })
  }
  return (
    <section className="space-y-3 rounded-lg border bg-canvas/50 p-4" aria-label="Video trên YouTube">
      <p>{scheduled ? `YouTube giữ lịch công khai lúc ${at(job.scheduled_at)}. Máy tính không cần bật vào giờ đó. Tạm dừng đăng bài trong ứng dụng không dừng được lịch này.` : 'Video đã ở trên kênh ở chế độ Riêng tư. Chỉ bạn xem được.'}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={RefreshCw} loading={act.isPending} onClick={() => act.mutate({ path: 'refresh' })}>Kiểm tra lại</Button>
        <Button size="sm" icon={CalendarClock} onClick={() => setWall(job.scheduled_at && scheduled ? toWall(job.scheduled_at, zone) : addMinutes(toWall(new Date(), zone), 60))}>{scheduled ? 'Đổi lịch trên YouTube' : 'Đặt giờ công khai'}</Button>
        {scheduled && <Button size="sm" icon={CalendarX2} onClick={() => void remove()}>Hủy lịch trên YouTube</Button>}
        {job.remote_video_id && <Button asChild size="sm" variant="ghost"><a href={`https://studio.youtube.com/video/${job.remote_video_id}/edit`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> YouTube Studio</a></Button>}
      </div>
      {wall !== null && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Giờ công khai" hint={`Theo múi giờ ${zone}, cách hiện tại ít nhất 15 phút`}><Input type="datetime-local" value={wall} onChange={(e) => setWall(e.target.value)} /></Field>
          <Button variant="primary" className="mb-6" disabled={!wall} loading={act.isPending} onClick={() => void move()}>Lưu lên YouTube</Button>
        </div>
      )}
    </section>
  )
}

/** The upload ended without an answer. The user looks at the channel and tells us which video it was. */
export function LinkUploadedVideo({ job }: { job: Job }) {
  const [url, setUrl] = useState('')
  const link = useAction(() => api.post(`/jobs/${job.id}/remote/link`, { url }), { success: 'Đã nối bài với video trên YouTube.', refresh: REFRESH })
  return (
    <Notice tone="warn" title="Video này đã có trên kênh chưa?">
      <p>Ứng dụng không tự tải lại để tránh đăng trùng. Mở YouTube Studio và tìm video. Nếu có, dán liên kết vào đây. Nếu chắc chắn không có, hãy hủy bài rồi tạo bài mới.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Input aria-label="Liên kết video YouTube" className="min-w-0 flex-1 basis-56" placeholder="https://youtube.com/shorts/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button icon={Link2} disabled={!url.trim()} loading={link.isPending} onClick={() => link.mutate(undefined)}>Nối với bài này</Button>
      </div>
    </Notice>
  )
}
