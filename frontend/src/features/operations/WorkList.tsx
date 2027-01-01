/** Things to do, each leading to the screen where it is done. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { ChevronRight, CircleAlert, CircleDot, Info } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { WorkItem } from '@/types/operations'

const LEVELS = {
  urgent: [CircleAlert, 'text-bad', 'Cần xử lý ngay'],
  today: [CircleDot, 'text-warn', 'Việc hôm nay'],
  info: [Info, 'text-muted', 'Khi có thời gian'],
} as const

export function WorkList({ items }: { items: WorkItem[] }) {
  return (
    <ul className="divide-y">
      {items.map((item) => {
        const [Icon, tone, label] = LEVELS[item.level]
        return (
          <li key={item.id}>
            <Link to={item.to} className="flex items-center gap-3 bg-panel px-5 py-3 transition-colors hover:bg-raised focus-visible:ring-inset">
              <Icon size={17} className={cn('shrink-0', tone)} aria-label={label} />
              <span className="min-w-0 flex-1"><span className="block font-medium">{item.title}</span>{item.hint && <span className="block text-support text-muted [overflow-wrap:anywhere]">{item.hint}</span>}</span>
              {item.id !== 'disk' && item.id !== 'report' && <span className="shrink-0 font-semibold tabular-nums">{formatNumber(item.count)}</span>}
              <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
