/** Everything worth checking before approval, as found by the server in the saved content. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ErrorState, RowsSkeleton } from '@/components/ui/display'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Content } from '@/types'
import type { Quality } from '@/types/operations'

const LEVELS = {
  error: [CircleAlert, 'text-bad', 'Lỗi, phải sửa mới đăng được', 'lỗi chặn đăng'],
  warning: [TriangleAlert, 'text-warn', 'Cần xem trước khi duyệt', 'mục cần xem'],
  info: [Info, 'text-info', 'Thông tin', 'thông tin'],
} as const
const ORDER = ['error', 'warning', 'info'] as const
const tint = { error: 'border-bad/35 bg-bad/5', warning: 'border-warn/35 bg-warn/5', info: 'border-info/30 bg-info/5' }

export const useQuality = (content: Content) => useQuery({ queryKey: ['content', 'quality', content.id, content.revision, content.status], queryFn: () => api.get<Quality>(`/content/${content.id}/quality`) })

export function QualityCheck({ query, onPanel }: { query: ReturnType<typeof useQuality>; onPanel: (panel: string) => void }) {
  const { data, error, refetch } = query
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!data) return <RowsSkeleton rows={2} />
  const { counts } = data
  return (
    <div className="space-y-3">
      {data.items.length ? (
        <dl className="grid grid-cols-3 gap-2">
          {ORDER.map((level) => {
            const [Icon, tone, , counter] = LEVELS[level]
            return (
              <div key={level} className={cn('flex flex-col-reverse rounded-lg border px-3 py-2', counts[level] ? tint[level] : 'text-muted')}>
                <dt className="text-xs leading-tight text-muted">{counter}</dt>
                <dd className={cn('flex items-center gap-1.5 text-lg font-semibold tabular-nums', counts[level] && tone)}><Icon size={15} aria-hidden /> {counts[level] ?? 0}</dd>
              </div>
            )
          })}
        </dl>
      ) : (
        <p className="flex items-center gap-2 rounded-lg border border-good/30 bg-good/5 px-3.5 py-3 text-support text-good"><CircleCheck size={16} /> Không phát hiện vấn đề nào</p>
      )}
      {ORDER.map((level) => {
        const items = data.items.filter((i) => i.level === level)
        const [Icon, tone, label] = LEVELS[level]
        if (!items.length) return null
        return (
          <section key={level} aria-label={label} className={cn('overflow-hidden rounded-lg border', level !== 'info' && tint[level])}>
            <h4 className={cn('flex items-center gap-1.5 px-3.5 pb-1 pt-2.5 text-xs font-semibold', tone)}><Icon size={14} aria-hidden /> {label}</h4>
            <ul className="divide-y">
              {items.map((item, i) => {
                const link = 'shrink-0 self-center rounded-md border bg-panel px-2.5 py-1 text-xs font-medium text-accent-soft transition-colors hover:border-accent-soft'
                return (
                  <li key={i} className="flex items-start gap-3 px-3.5 py-2.5">
                    <p className="min-w-0 flex-1 text-support [overflow-wrap:anywhere]"><span className="text-muted">{item.group}: </span>{item.text}{item.hint && <span className="mt-0.5 block text-xs text-muted">{item.hint}</span>}</p>
                    {item.to && item.to !== 'publish' && (item.to.startsWith('/') ? <Link to={item.to} className={link}>Mở</Link> : <button type="button" className={link} onClick={() => onPanel(item.to)}>Sửa</button>)}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      <p className="text-xs text-muted">Kiểm tra này không thay cho việc bạn tự xác nhận quyền sử dụng video và quy định của nền tảng.</p>
    </div>
  )
}
