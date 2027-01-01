/** Findings of a check, worst first. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Issue } from '@/types/centers'

const LOOK = { error: [CircleX, 'text-bad', 'Lỗi'], warning: [TriangleAlert, 'text-warn', 'Cảnh báo'], info: [Info, 'text-info', 'Gợi ý'] } as const
const ORDER = ['error', 'warning', 'info']

export function Issues({ issues, ok }: { issues: Issue[]; ok: string }) {
  if (!issues.length) return <p className="flex items-center gap-2 text-support"><CircleCheck size={15} className="text-good" /> {ok}</p>
  return (
    <ul className="space-y-1.5">
      {[...issues].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level)).map((issue, i) => {
        const [Icon, color, label] = LOOK[issue.level]
        return <li key={i} className="flex gap-2 text-support"><Icon size={15} className={cn('mt-0.5 shrink-0', color)} aria-label={label} /><span>{issue.message}</span></li>
      })}
    </ul>
  )
}
