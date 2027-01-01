/** What the app needs to run, and what needs the user's attention. Everything here comes from the API. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Captions, Cpu, Film, Globe, HardDrive, MonitorPlay, Sparkles, type LucideIcon } from 'lucide-react'
import { useDashboard, useHealth } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import type { Job, ManualTask, ModelList, Paged } from '@/types'
import type { Workbench } from '@/types/operations'

export type CheckState = 'ok' | 'off' | 'problem'
export interface Check {
  id: string
  name: string
  icon: LucideIcon
  state: CheckState
  text: string
  to?: string
}

export const useModels = () =>
  useQuery({ queryKey: ['models'], queryFn: () => api.get<ModelList>('/ai/models'), refetchInterval: 60_000 })

export const useWorkbench = () =>
  useQuery({ queryKey: ['workbench'], queryFn: () => api.get<Workbench>('/workbench'), refetchInterval: 30_000 })

export function useChecks(): { checks: Check[]; offline: boolean } {
  const { data: health, isError } = useHealth()
  const models = useModels().data
  if (!health) return { checks: [], offline: isError }
  const { facebook, youtube, ffmpeg, worker, whisper, disk } = health
  const low = disk.free / disk.total < 0.05
  return {
    offline: isError,
    checks: [
      { id: 'worker', name: 'Background Worker', icon: Cpu, state: worker.ok ? 'ok' : 'problem', text: worker.ok ? 'Đang chạy' : 'Đã dừng, bài lên lịch sẽ không được đăng' },
      {
        id: 'facebook',
        name: 'Facebook API',
        icon: Globe,
        state: facebook.ok ? 'ok' : facebook.connected ? 'problem' : 'off',
        text: !facebook.connected ? 'Chưa kết nối Page' : facebook.ok ? `${facebook.connected} Page, ${facebook.graph_api_version}` : `Cần kiểm tra: ${facebook.problems.join(', ')}`,
        to: '/accounts',
      },
      {
        id: 'youtube',
        name: 'YouTube API',
        icon: MonitorPlay,
        state: youtube.quota.buckets.some((b) => b.state === 'exhausted') ? 'problem' : youtube.ok ? 'ok' : youtube.connected ? 'problem' : 'off',
        text: !youtube.connected ? 'Chưa kết nối kênh' : !youtube.ok ? `Cần kiểm tra: ${youtube.problems.join(', ')}` : youtube.quota.buckets.some((b) => b.state === 'exhausted') ? 'Hết hạn mức hôm nay' : `${youtube.connected} kênh, đã dùng ${youtube.quota.buckets[0].used}/${youtube.quota.buckets[0].limit} lượt tải lên`,
        to: '/accounts',
      },
      { id: 'ffmpeg', name: 'FFmpeg', icon: Film, state: ffmpeg.ok ? 'ok' : 'problem', text: ffmpeg.ok ? `Sẵn sàng${ffmpeg.version && ffmpeg.version.length < 12 ? `, ${ffmpeg.version}` : ''}` : 'Chưa cài, không xử lý được video' },
      {
        id: 'ollama',
        name: 'Ollama',
        icon: Sparkles,
        state: models?.available ? 'ok' : 'off',
        text: !models ? 'Đang kiểm tra' : models.available ? `${models.models.length} mô hình trên máy` : 'Tùy chọn, chưa chạy',
        to: '/assistant',
      },
      { id: 'whisper', name: 'Whisper', icon: Captions, state: whisper.ready ? 'ok' : 'off', text: whisper.ready ? `Mô hình ${whisper.model}` : whisper.installed ? 'Tùy chọn, chưa tải mô hình' : 'Tùy chọn, chưa cài', to: '/settings#whisper' },
      { id: 'disk', name: 'Disk Storage', icon: HardDrive, state: low ? 'problem' : 'ok', text: `Còn ${formatBytes(disk.free)} trên ${formatBytes(disk.total)}` },
    ],
  }
}

export interface Notice {
  id: string
  title: string
  text: string
  to: string
  status: string
}

/** Posts that failed or wait for a decision, manual steps, content to approve and broken components. */
export function useAttention() {
  const { checks } = useChecks()
  const dashboard = useDashboard().data
  const jobs = useQuery({
    queryKey: ['jobs', 'attention'],
    queryFn: () => api.get<Paged<Job>>('/jobs', { status: 'failed,needs_review,missed', page_size: 6 }),
    refetchInterval: 15_000,
  }).data
  const manual = useQuery({ queryKey: ['manual-tasks', false], queryFn: () => api.get<ManualTask[]>('/affiliate/manual-tasks'), refetchInterval: 30_000 }).data
  const work = useWorkbench().data
  const waiting = dashboard?.awaiting_approval ?? 0
  const items: Notice[] = [
    ...checks.filter((c) => c.state === 'problem').map((c) => ({ id: c.id, title: c.name, text: c.text, to: c.to ?? '/logs', status: 'error' })),
    ...(jobs?.items ?? []).map((job) => ({ id: `job-${job.id}`, title: job.title || 'Bài chưa có tiêu đề', text: job.error || job.page_name, to: `/queue?status=all&job=${job.id}`, status: job.status })),
    ...(waiting ? [{ id: 'approve', title: `${waiting} video chờ duyệt`, text: 'Xem lại nội dung trước khi đăng', to: '/library?status=awaiting_approval', status: 'awaiting_approval' }] : []),
    ...(manual?.length ? [{ id: 'manual', title: `${manual.length} bài cần làm tay`, text: 'Gắn sản phẩm, link hoặc nhãn hợp tác', to: '/affiliate?tab=manual', status: 'pending' }] : []),
  ]
  const badges: Record<string, number> = {
    '/studio': waiting,
    '/queue': (dashboard?.failed ?? 0) + (dashboard?.attention ?? 0),
    '/automation': work?.items.find((i) => i.id === 'automation')?.count ?? 0,
    '/affiliate': manual?.length ?? 0,
  }
  return { items, badges, hidden: Math.max(0, (jobs?.total ?? 0) - (jobs?.items.length ?? 0)) }
}
