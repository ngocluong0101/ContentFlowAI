/** Queue actions shared by the dashboard and the queue. The server decides what is allowed. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Ban, Clapperboard, ExternalLink, PanelRightOpen, Pause, Play, RotateCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useConfirm, type MenuItem } from '@/components/ui/overlay'
import { useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import { PLATFORM_NAMES } from '@/lib/labels'
import type { Job } from '@/types'

export const RETRYABLE = ['failed', 'missed', 'needs_review']
/** Nothing left to cancel here. A video already on YouTube is changed through its own actions. */
export const CLOSED = ['published', 'cancelled', 'platform_processing', 'remote_scheduled', 'uploaded_private']

export function useJobActions(onOpen: (id: number) => void) {
  const confirm = useConfirm()
  const navigate = useNavigate()
  const act = useAction(({ id, path }: { id: number; path: string }) => api.post(`/jobs/${id}/${path}`), {
    success: 'Đã cập nhật.',
    refresh: ['jobs', 'job', 'dashboard', 'videos'],
  })
  const cancel = async (job: Job) => {
    const ok = await confirm({ title: 'Hủy bài này?', body: `${job.title || 'Bài chưa có tiêu đề'} trên ${job.page_name}. Video và nội dung vẫn được giữ.`, action: 'Hủy bài', danger: true })
    if (ok) act.mutate({ id: job.id, path: 'cancel' })
  }
  const retry = (job: Job) => act.mutate({ id: job.id, path: 'retry' })
  const activate = (job: Job) => act.mutate({ id: job.id, path: 'activate' })
  const hold = (job: Job) => act.mutate({ id: job.id, path: job.paused ? 'resume' : 'pause' })
  const menu = (job: Job): (MenuItem | false)[] => [
    { label: 'Xem chi tiết, đổi giờ', icon: PanelRightOpen, onSelect: () => onOpen(job.id) },
    { label: 'Mở Studio', icon: Clapperboard, onSelect: () => void navigate(`/studio/${job.video_id}`) },
    Boolean(job.permalink) && { label: `Xem trên ${PLATFORM_NAMES[job.platform]}`, icon: ExternalLink, onSelect: () => window.open(job.permalink, '_blank', 'noreferrer') },
    job.status === 'draft' && { label: 'Kích hoạt lịch', icon: Play, disabled: !job.scheduled_at, onSelect: () => activate(job) },
    job.status === 'scheduled' && { label: job.paused ? 'Tiếp tục bài này' : 'Tạm dừng bài này', icon: job.paused ? Play : Pause, onSelect: () => hold(job) },
    RETRYABLE.includes(job.status) && { label: 'Thử lại', icon: RotateCw, onSelect: () => retry(job) },
    !CLOSED.includes(job.status) && { label: 'Hủy bài', icon: Ban, danger: true, disabled: job.cancel_requested, onSelect: () => void cancel(job) },
  ]
  return { menu, hold, retry, activate, cancel, pendingId: act.isPending ? act.variables?.id : undefined }
}
