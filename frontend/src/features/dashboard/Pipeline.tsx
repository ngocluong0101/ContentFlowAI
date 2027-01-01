/** Where every video stands between import and publication. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { CalendarClock, CircleCheck, Import, PencilLine, ShieldCheck, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

const STAGES: { label: string; note: string; icon: LucideIcon; statuses: string[] }[] = [
  { label: 'Đã nhập', note: 'Chưa soạn', icon: Import, statuses: ['imported'] },
  { label: 'Đang soạn', note: 'Gồm chờ duyệt', icon: PencilLine, statuses: ['editing', 'processing', 'draft', 'awaiting_approval'] },
  { label: 'Đã duyệt', note: 'Chờ lên lịch', icon: ShieldCheck, statuses: ['approved'] },
  { label: 'Đã lên lịch', note: 'Gồm đang gửi', icon: CalendarClock, statuses: ['scheduled', 'uploading', 'platform_processing', 'remote_scheduled'] },
  { label: 'Đã đăng', note: 'Đã xác nhận', icon: CircleCheck, statuses: ['published', 'uploaded_private'] },
]

export function Pipeline({ statuses }: { statuses: Record<string, number> | undefined }) {
  return (
    <ol className="grid grid-cols-1 gap-1 p-3 sm:grid-cols-5 sm:gap-0 sm:px-3 sm:py-5">
      {STAGES.map(({ label, note, icon: Icon, statuses: wanted }, index) => {
        const count = statuses && wanted.reduce((sum, s) => sum + (statuses[s] ?? 0), 0)
        return (
          <li key={label} className="relative">
            {/* The rail between two stages lights up when the earlier one holds videos. */}
            {index < STAGES.length - 1 && <span aria-hidden className={cn('absolute left-[calc(50%+1.75rem)] right-[calc(-50%+1.75rem)] top-[2.1rem] hidden h-0.5 rounded-full bg-line-strong sm:block', count && 'bg-chart/60')} />}
            <Link to={`/library?status=${wanted.join(',')}`} className="flex h-full items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-raised/70 sm:flex-col sm:gap-2 sm:text-center">
              <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-line bg-raised/50 text-muted', count && 'border-accent-soft/30 bg-accent/15 text-accent-soft', count && index === 4 && 'border-good/40 bg-good/10 text-good')}>
                <Icon size={19} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{label}</span>
                <span className="block text-xs text-muted">{note}</span>
              </span>
              <span className="text-2xl font-semibold tabular-nums sm:order-none">{count === undefined ? '–' : formatNumber(count)}</span>
            </Link>
          </li>
        )
      })}
    </ol>
  )
}
