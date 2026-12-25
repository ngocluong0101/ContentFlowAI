/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { CircleCheck, CircleDashed, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { RowsSkeleton } from '@/components/ui/display'
import { useChecks, type CheckState } from '@/hooks/system'
import { cn } from '@/lib/utils'

const STATES = {
  ok: { icon: CircleCheck, tone: 'text-good', label: 'Hoạt động' },
  off: { icon: CircleDashed, tone: 'text-muted', label: 'Không dùng' },
  problem: { icon: TriangleAlert, tone: 'text-warn', label: 'Cần chú ý' },
} satisfies Record<CheckState, unknown>

export function SystemHealth() {
  const { checks } = useChecks()
  if (!checks.length) return <RowsSkeleton rows={4} />
  return (
    <ul className="divide-y">
      {checks.map((check) => {
        const { icon: Icon, tone, label } = STATES[check.state]
        const body = (
          <>
            <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised text-muted', check.state === 'problem' && 'bg-warn/10 text-warn')}>
              <check.icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{check.name}</span>
              <span className={cn('block text-xs text-muted', check.state !== 'problem' && 'truncate')} title={check.text}>{check.text}</span>
            </span>
            <Icon size={16} className={cn('shrink-0', tone)} aria-label={label} />
          </>
        )
        const row = 'flex items-center gap-3 bg-panel px-5 py-2.5'
        return (
          <li key={check.id} className="flex">
            {check.to ? <Link to={check.to} className={cn(row, 'min-w-0 flex-1 transition-colors hover:bg-raised')}>{body}</Link> : <div className={cn(row, 'min-w-0 flex-1')}>{body}</div>}
          </li>
        )
      })}
    </ul>
  )
}
