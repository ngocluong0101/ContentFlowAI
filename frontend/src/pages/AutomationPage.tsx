/** Workflow templates and their runs. Nothing here approves or publishes. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck2, Columns2, Hand, Play, Scissors, ShoppingBag, Workflow, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, PageHeader, Pager, Panel, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { RunDetail } from '@/features/automation/RunDetail'
import { StartDialog } from '@/features/automation/StartDialog'
import { api } from '@/lib/api'
import { fromNow } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Paged } from '@/types'
import type { RunRow, RunTemplate } from '@/types/operations'

const ICONS: Record<string, LucideIcon> = { clips: Scissors, products: ShoppingBag, platforms: Columns2, weekly: CalendarCheck2 }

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
        <section aria-labelledby="templates">
          <h2 id="templates" className="mb-3 text-section font-semibold tracking-[-0.015em]">Bắt đầu từ mẫu</h2>
          {templates.error ? <Panel><ErrorState error={templates.error} onRetry={() => void templates.refetch()} /></Panel> : !templates.data ? <Panel flush><RowsSkeleton rows={4} /></Panel> : (
            <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
              {templates.data.map((t) => <li key={t.id}><Template template={t} onStart={() => setStarting(t)} /></li>)}
            </ul>
          )}
        </section>
        <Panel title="Quy trình đã chạy" flush>
          {runs.error && !runs.data ? <ErrorState error={runs.error} onRetry={() => void runs.refetch()} /> : !runs.data ? <RowsSkeleton rows={3} /> : !runs.data.items.length ? <EmptyState icon={Workflow} title="Chưa chạy quy trình nào">Chọn một mẫu ở trên để bắt đầu.</EmptyState> : (
            <ul className="divide-y">
              {runs.data.items.map((r) => (
                <li key={r.id}>
                  <Link to={`/automation?run=${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-raised focus-visible:ring-inset">
                    <span className="min-w-0 flex-1 basis-60"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-support text-muted">{r.current ? `${r.current}${r.message ? `: ${r.message}` : ''}` : r.template_name}</span></span>
                    <span className="flex w-36 items-center gap-2.5 text-xs tabular-nums text-muted">
                      <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised"><span className={cn('block h-full rounded-full bg-chart', r.status === 'waiting' && 'bg-warn', r.status === 'failed' && 'bg-bad', r.done === r.total && 'bg-good')} style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }} /></span>
                      {r.done}/{r.total} bước
                    </span>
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

function Template({ template, onStart }: { template: RunTemplate; onStart: () => void }) {
  const Icon = ICONS[template.id] ?? Workflow
  // `gate` only means a step cannot be switched off. The steps that wait for the user say so in their name.
  const waits = (label: string) => label.startsWith('Bạn')
  const stops = template.steps.filter((s) => waits(s.label)).length
  return (
    <article className="workspace-panel flex h-full flex-col rounded-xl border bg-panel p-5 shadow-card transition-colors hover:border-accent-soft/50">
      <div className="flex items-start gap-3">
        <span className="ai-mark flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"><Icon size={19} strokeWidth={1.8} /></span>
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug">{template.name}</h3>
          <p className="mt-0.5 text-xs text-muted">{template.steps.length} bước{stops > 0 && `, ${stops} chỗ bạn quyết định`}</p>
        </div>
      </div>
      <p className="mt-3 text-support leading-relaxed text-muted">{template.description}</p>
      <ol className="mb-5 mt-4 flex-1">
        {template.steps.map((s, i) => (
          <li key={s.id} className="relative flex gap-3 pb-2.5 text-support last:pb-0">
            {i < template.steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-[9px] top-5 w-px bg-line-strong/70" />}
            <span aria-hidden className={cn('flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border border-line-strong text-micro tabular-nums text-muted', waits(s.label) && 'border-warn/50 bg-warn/10 text-warn')}>{waits(s.label) ? <Hand size={11} /> : i + 1}</span>
            <span className="min-w-0 flex-1 leading-[19px]">{s.label}</span>
            {waits(s.label) && <Badge tone="warn" className="h-[19px]">Chờ bạn</Badge>}
          </li>
        ))}
      </ol>
      <Button variant="primary" icon={Play} className="w-full" aria-label={`Bắt đầu: ${template.name}`} onClick={onStart}>Bắt đầu</Button>
    </article>
  )
}
