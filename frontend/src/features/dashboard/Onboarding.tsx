/** Setup steps ticked from live data. Disappears once every step is done. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Check, ChevronDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useQuick } from '@/features/quick/QuickActions'
import { useHealth, useStored } from '@/hooks/data'
import { cn } from '@/lib/utils'
import type { Dashboard } from '@/types'

interface Step {
  title: string
  text: string
  done: boolean
  action: { label: string; to?: string; run?: () => void }
}

export function Onboarding({ data, statuses }: { data: Dashboard; statuses: Record<string, number> }) {
  const health = useHealth().data
  const quick = useQuick()
  const [closed, setClosed] = useStored<boolean>('onboarding-closed', false)
  if (!health) return null
  const posts = Object.entries(data.jobs ?? {}).reduce((sum, [status, count]) => (status === 'draft' ? sum : sum + count), 0) || data.scheduled + data.published
  const steps: Step[] = [
    { title: 'Kiểm tra FFmpeg', text: health.ffmpeg.ok ? 'Sẵn sàng xử lý video' : 'Cần có để nhập và xử lý video', done: health.ffmpeg.ok, action: { label: 'Xem nhật ký', to: '/logs' } },
    { title: 'Nhập video đầu tiên', text: 'Tệp gốc trên máy không bị thay đổi', done: data.videos > 0, action: { label: 'Nhập video', to: '/library?import=1' } },
    { title: 'Kết nối Facebook Page', text: 'Dùng Page Access Token chính thức', done: health.facebook.connected > 0, action: { label: 'Kết nối', to: '/accounts?connect=1' } },
    { title: 'Duyệt nội dung', text: 'Chỉ nội dung đã duyệt mới được đăng', done: posts > 0 || (statuses.approved ?? 0) > 0, action: { label: 'Mở Studio', run: () => quick.openStudio('Duyệt nội dung', 'publish') } },
    { title: 'Lên lịch video đầu tiên', text: 'Chọn Page và giờ đăng', done: posts > 0, action: { label: 'Lên lịch', run: () => quick.schedule() } },
  ]
  const done = steps.filter((s) => s.done).length
  if (done === steps.length) return null
  const next = steps.findIndex((s) => !s.done)
  return (
    <section className="mb-6 overflow-hidden rounded-xl border bg-panel shadow-card" aria-label="Thiết lập ban đầu">
      <button type="button" aria-expanded={!closed} onClick={() => setClosed(!closed)} className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-raised/60">
        <span className="flex-1">
          <span className="block text-base font-semibold">Thiết lập ban đầu</span>
          <span className="text-support text-muted">Đã xong {done}/{steps.length} bước{closed && `, tiếp theo: ${steps[next].title}`}</span>
        </span>
        <span className="hidden w-40 gap-1 sm:flex" aria-hidden>{steps.map((s) => <span key={s.title} className={cn('h-1.5 flex-1 rounded-full bg-raised', s.done && 'bg-good')} />)}</span>
        <ChevronDown size={17} className={cn('text-muted transition-transform', !closed && 'rotate-180')} />
      </button>
      {!closed && (
        <ol className="grid gap-px border-t bg-line md:grid-cols-5">
          {steps.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3 bg-panel px-5 py-4 md:flex-col">
              <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-xs font-semibold tabular-nums text-muted', step.done && 'border-transparent bg-good/15 text-good', index === next && 'border-accent text-accent-soft')}>
                {step.done ? <Check size={13} strokeWidth={3} aria-label="Đã xong" /> : index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block font-medium', step.done && 'text-muted')}>{step.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">{step.text}</span>
              </span>
              {!step.done &&
                (step.action.to ? (
                  <Button asChild size="sm" variant={index === next ? 'primary' : 'secondary'}><Link to={step.action.to}>{step.action.label}</Link></Button>
                ) : (
                  <Button size="sm" variant={index === next ? 'primary' : 'secondary'} onClick={step.action.run}>{step.action.label}</Button>
                ))}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
