/** Steps the official API cannot do, listed per published post. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { CheckCheck, Copy, ExternalLink, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { Segmented } from '@/components/ui/form'
import { JobDialog } from '@/features/jobs/dialogs'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { copyText } from '@/lib/utils'
import type { ManualTask } from '@/types'

const Links = ({ products }: { products: ManualTask['products'] }) => (
  <ul className="mt-1 space-y-1">{products.map((p) => <li key={p.product_id} className="flex items-center gap-1 text-muted"><span className="truncate">{p.name}</span><IconButton label={`Sao chép link ${p.name}`} icon={Copy} onClick={() => void copyText(p.url, 'Đã sao chép link.')} /></li>)}</ul>
)

export function ManualTasks() {
  const { at } = useZone()
  const [done, setDone] = useState(false)
  const [job, setJob] = useState<number | null>(null)
  const { data } = useQuery({ queryKey: ['manual-tasks', done], queryFn: () => api.get<ManualTask[]>('/affiliate/manual-tasks', { done }) })
  const mark = useAction(({ id, value }: { id: number; value: boolean }) => api.post(`/jobs/${id}/manual`, { done: value }), { success: 'Đã cập nhật.', refresh: ['manual-tasks', 'jobs'] })
  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-muted">API chính thức không gắn được sản phẩm vào Reels, và link trong mô tả Shorts không bấm được. Làm các bước này trên Facebook hoặc YouTube Studio rồi đánh dấu xong.</p>
        <Segmented label="Lọc việc" value={done ? 'done' : 'open'} onChange={(v) => setDone(v === 'done')} options={[{ value: 'open', label: 'Cần làm' }, { value: 'done', label: 'Đã xong' }]} />
      </div>
      {!data ? <RowsSkeleton rows={2} /> : data.length ? (
        <ul className="divide-y rounded-lg border">
          {data.map((task) => (
            <li key={task.job.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-medium">{task.job.title || 'Chưa có tiêu đề'}</p><p className="flex items-center gap-1.5 text-xs text-muted"><PlatformIcon platform={task.job.platform} /> {task.job.page_name}, {at(task.job.published_at)}</p></div>
                <div className="flex gap-2">
                  {task.job.permalink && <Button asChild size="sm"><a href={task.job.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Mở bài</a></Button>}
                  {task.job.manual_status && <Button size="sm" variant={done ? 'secondary' : 'primary'} icon={done ? Undo2 : CheckCheck} onClick={() => mark.mutate({ id: task.job.id, value: !done })}>{done ? 'Chưa xong' : 'Đã làm xong'}</Button>}
                </div>
              </div>
              <ol className="list-decimal space-y-2 pl-5">
                {task.job.platform === 'youtube' && <li>Đặt link ở trang kênh hoặc video liên quan. Vị trí khác trong Shorts không bấm được:<Links products={task.products} /></li>}
                {task.needs_product_tag && task.job.platform !== 'youtube' && <li>Gắn thẻ sản phẩm vào video:<Links products={task.products} /></li>}
                {task.needs_paid_partnership && task.job.platform !== 'youtube' && <li>Bật nhãn Hợp tác trả phí trong phần chỉnh sửa bài.</li>}
                {['failed', 'unknown'].includes(task.job.comment_status) && <li>Bình luận Affiliate: <StatusBadge status={task.job.comment_status} className="mx-1" /><Button size="sm" className="ml-2" onClick={() => setJob(task.job.id)}>Xử lý</Button>{task.comment && <p className="mt-1 whitespace-pre-wrap text-xs text-muted [overflow-wrap:anywhere]">{task.comment}</p>}</li>}
              </ol>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={CheckCheck} title={done ? 'Chưa có việc nào hoàn tất' : 'Không còn việc nào'}>{!done && 'Bài đã đăng cần gắn sản phẩm bằng tay sẽ hiện ở đây.'}</EmptyState>}
      {job && <JobDialog jobId={job} onClose={() => setJob(null)} />}
    </div>
  )
}
