/** Background tasks with cancel and retry. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Ban, Cog, RotateCw } from 'lucide-react'
import { IconButton } from '@/components/ui/button'
import { EmptyState, Progress, StatusBadge } from '@/components/ui/display'
import { useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import { TASK_KINDS } from '@/lib/labels'
import { fromNow } from '@/lib/time'
import type { Task } from '@/types'

export function TaskList({ tasks }: { tasks: Task[] | undefined }) {
  const cancel = useAction((id: number) => api.post(`/tasks/${id}/cancel`), { success: 'Đã yêu cầu hủy.', refresh: ['tasks', 'videos'] })
  const retry = useAction((id: number) => api.post(`/tasks/${id}/retry`), { success: 'Đã xếp hàng lại.', refresh: ['tasks', 'videos'] })
  if (!tasks?.length) return <EmptyState icon={Cog} title="Chưa có tác vụ nào" />
  return (
    <ul className="divide-y">
      {tasks.map((task) => {
        const active = task.status === 'queued' || task.status === 'running'
        return (
          <li key={task.id} className="flex items-center gap-3 px-5 py-3.5">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="font-medium">{TASK_KINDS[task.kind] ?? task.kind}</span>
                <StatusBadge status={task.status} />
              </div>
              {task.status === 'running' && <Progress value={task.progress} label="Tiến độ" />}
              <p className="text-xs text-muted [overflow-wrap:anywhere]">
                {task.error ? <span className="text-bad">{task.error}</span> : active && task.message ? task.message : fromNow(task.finished_at ?? task.created_at)}
              </p>
            </div>
            {active && <IconButton label="Hủy tác vụ" icon={Ban} disabled={task.cancel_requested} onClick={() => cancel.mutate(task.id)} />}
            {(task.status === 'failed' || task.status === 'cancelled') && <IconButton label="Chạy lại" icon={RotateCw} onClick={() => retry.mutate(task.id)} />}
          </li>
        )
      })}
    </ul>
  )
}
