/** Everything worth checking before approval, as found by the server in the saved content. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ErrorState, RowsSkeleton } from '@/components/ui/display'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Content } from '@/types'
import type { Quality } from '@/types/operations'

const LEVELS = { error: [CircleAlert, 'text-bad', 'Lỗi'], warning: [TriangleAlert, 'text-warn', 'Cần xem'], info: [Info, 'text-info', 'Thông tin'] } as const

export const useQuality = (content: Content) => useQuery({ queryKey: ['content', 'quality', content.id, content.revision, content.status], queryFn: () => api.get<Quality>(`/content/${content.id}/quality`) })

export function QualityCheck({ query, onPanel }: { query: ReturnType<typeof useQuality>; onPanel: (panel: string) => void }) {
  const { data, error, refetch } = query
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!data) return <RowsSkeleton rows={2} />
  const { counts } = data
  return (
    <div className="space-y-2">
      <p className="text-support text-muted">{data.items.length ? [counts.error && `${counts.error} lỗi chặn đăng`, counts.warning && `${counts.warning} mục cần xem`, counts.info && `${counts.info} thông tin`].filter(Boolean).join(', ') : <span className="inline-flex items-center gap-1.5 text-good"><CircleCheck size={15} /> Không phát hiện vấn đề nào</span>}</p>
      {data.items.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {data.items.map((item, i) => {
            const [Icon, tone, label] = LEVELS[item.level]
            const link = 'shrink-0 self-center text-support font-medium text-accent-soft hover:underline'
            return (
              <li key={i} className="flex items-start gap-2.5 px-3.5 py-2.5">
                <Icon size={16} className={cn('mt-0.5 shrink-0', tone)} aria-label={label} />
                <p className="min-w-0 flex-1 text-support [overflow-wrap:anywhere]"><span className="text-muted">{item.group}: </span>{item.text}{item.hint && <span className="block text-xs text-muted">{item.hint}</span>}</p>
                {item.to && item.to !== 'publish' && (item.to.startsWith('/') ? <Link to={item.to} className={link}>Mở</Link> : <button type="button" className={link} onClick={() => onPanel(item.to)}>Sửa</button>)}
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-muted">Kiểm tra này không thay cho việc bạn tự xác nhận quyền sử dụng video và quy định của nền tảng.</p>
    </div>
  )
}
