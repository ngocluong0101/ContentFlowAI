/** Setup steps ticked from live data. Disappears once every step is done. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { StudioArt } from './StudioArt'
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
  const [closed, setClosed] = useStored<boolean>('onboarding-closed', true)
  if (!health) return null
  const posts = Object.entries(data.jobs ?? {}).reduce((sum, [status, count]) => (status === 'draft' ? sum : sum + count), 0) || data.scheduled + data.published
  const steps: Step[] = [
    { title: 'Kiểm tra FFmpeg', text: health.ffmpeg.ok ? 'Sẵn sàng xử lý video' : 'Cần có để nhập và xử lý video', done: health.ffmpeg.ok, action: { label: 'Xem nhật ký', to: '/logs' } },
    { title: 'Nhập video đầu tiên', text: 'Tệp gốc trên máy không bị thay đổi', done: data.videos > 0, action: { label: 'Nhập video', to: '/library?import=1' } },
    { title: 'Kết nối Facebook hoặc YouTube', text: 'Chỉ dùng API chính thức', done: health.facebook.connected + health.youtube.connected > 0, action: { label: 'Kết nối', to: '/accounts' } },
    { title: 'Duyệt nội dung', text: 'Chỉ nội dung đã duyệt mới được đăng', done: posts > 0 || (statuses.approved ?? 0) > 0, action: { label: 'Mở Studio', run: () => quick.openStudio('Duyệt nội dung', 'publish') } },
    { title: 'Lên lịch video đầu tiên', text: 'Chọn nơi đăng và giờ đăng', done: posts > 0, action: { label: 'Lên lịch', run: () => quick.schedule() } },
  ]
  const done = steps.filter((s) => s.done).length
  if (done === steps.length) return null
  const next = steps.findIndex((s) => !s.done)
  const current = steps[next]
  return (
    <section className="mb-5 overflow-hidden rounded-2xl border bg-panel shadow-card" aria-label="Thiết lập ban đầu">
      <div className="relative isolate overflow-hidden bg-[linear-gradient(115deg,#14295a,#1d3b8a_55%,#3b3aa0)] px-5 py-6 text-white sm:px-7">
        <StudioArt />
        <div className="relative md:w-[55%]">
          <div className="flex items-center gap-3 text-xs font-medium text-[#c3d4ff]">
            Thiết lập ban đầu · {done}/{steps.length}
            <span className="flex w-24 gap-1" aria-hidden>{steps.map(s => <span key={s.title} className={cn('h-1 flex-1 rounded-full bg-white/25', s.done && 'bg-[#7ee0f5]')} />)}</span>
          </div>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">{current.title}</h2>
          <p className="mt-1 text-sm text-[#dbe5ff]">{current.text}.</p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button asChild={!!current.action.to} onClick={current.action.run} className="border-transparent bg-white text-[#1d3b8a] hover:bg-[#e4ebff]">
              {current.action.to ? <Link to={current.action.to}>{current.action.label}</Link> : current.action.label}
            </Button>
            <button type="button" aria-expanded={!closed} onClick={() => setClosed(!closed)} className="flex h-9 items-center gap-2 rounded text-support font-medium hover:underline">
              {closed ? 'Xem các bước' : 'Thu gọn'} <ChevronDown size={16} className={cn('transition-transform', !closed && 'rotate-180')} />
            </button>
          </div>
        </div>
      </div>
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
