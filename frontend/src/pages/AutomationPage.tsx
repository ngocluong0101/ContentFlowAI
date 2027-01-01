/** Workflow templates and their runs. Nothing here approves or publishes. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Hand, Play, Workflow } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Pager, Panel, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { RunDetail } from '@/features/automation/RunDetail'
import { StartDialog } from '@/features/automation/StartDialog'
import { api } from '@/lib/api'
import { fromNow } from '@/lib/time'
import type { Paged } from '@/types'
import type { RunRow, RunTemplate } from '@/types/operations'

export default function AutomationPage() {
  const id = Number(useSearchParams()[0].get('run'))
  return id ? <RunDetail key={id} id={id} /> : <Overview />
}

function Overview() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [starting, setStarting] = useState<RunTemplate | null>(null)
  const templates = useQuery({ queryKey: ['automation', 'templates'], queryFn: () => api.get<RunTemplate[]>('/automation/templates'), staleTime: Infinity })
  const runs = useQuery({ queryKey: ['automation', 'runs', page], queryFn: () => api.get<Paged<RunRow>>('/automation/runs', { page }), refetchInterval: 5000 })
  return (
    <>
      <PageHeader title="Quy trình tự động" note="Ứng dụng làm phần việc lặp lại và dừng ở những chỗ bạn cần quyết định. Không quy trình nào tự duyệt hay tự đăng bài." />
      <div className="space-y-5">
        <Panel title="Bắt đầu từ mẫu" flush>
          {templates.error ? <ErrorState error={templates.error} onRetry={() => void templates.refetch()} /> : !templates.data ? <RowsSkeleton rows={4} /> : (
            <ul className="grid gap-px overflow-hidden rounded-b-xl bg-line md:grid-cols-2">
              {templates.data.map((t) => (
                <li key={t.id} className="flex flex-col bg-panel p-5">
                  <h3 className="font-semibold">{t.name}</h3>
                  <p className="mt-1 text-support text-muted">{t.description}</p>
                  <ol className="mb-4 mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 text-support">
                    {t.steps.map((s, i) => <li key={s.id} className="inline-flex items-center gap-1">{i > 0 && <ChevronRight size={13} className="text-muted" aria-hidden />}{s.label.startsWith('Bạn') && <Hand size={13} className="text-warn" aria-hidden />}{s.label}</li>)}
                  </ol>
                  <Button className="mt-auto self-start" icon={Play} aria-label={`Bắt đầu: ${t.name}`} onClick={() => setStarting(t)}>Bắt đầu</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Quy trình đã chạy" flush>
          {runs.error && !runs.data ? <ErrorState error={runs.error} onRetry={() => void runs.refetch()} /> : !runs.data ? <RowsSkeleton rows={3} /> : !runs.data.items.length ? <EmptyState icon={Workflow} title="Chưa chạy quy trình nào">Chọn một mẫu ở trên để bắt đầu.</EmptyState> : (
            <ul className="divide-y">
              {runs.data.items.map((r) => (
                <li key={r.id}>
                  <Link to={`/automation?run=${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-raised focus-visible:ring-inset">
                    <span className="min-w-0 flex-1 basis-60"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-support text-muted">{r.current ? `${r.current}${r.message ? `: ${r.message}` : ''}` : r.template_name}</span></span>
                    <span className="text-support tabular-nums text-muted">{r.done}/{r.total} bước</span>
                    <StatusBadge status={r.status === 'waiting' ? 'waiting_user' : r.status} />
                    <span className="w-28 text-right text-xs text-muted">{fromNow(r.updated_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {runs.data && <Pager page={page} pageSize={runs.data.page_size} total={runs.data.total} onChange={setPage} />}
        </Panel>
      </div>
      {starting && <StartDialog template={starting} onClose={() => setStarting(null)} onStarted={(run) => void navigate(`/automation?run=${run.id}`)} />}
    </>
  )
}
