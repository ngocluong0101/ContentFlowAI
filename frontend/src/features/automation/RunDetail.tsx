/** One run: where it is, what it needs from the user, and what it did. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Ban, Check, CircleDashed, ClipboardPaste, Copy, Hand, LoaderCircle, RotateCw, SkipForward, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState, Notice, PageHeader, Panel, Progress, RowsSkeleton, StatusBadge, tints, tones } from '@/components/ui/display'
import { Checkbox, Field, Textarea } from '@/components/ui/form'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { ReportView } from '@/features/operations/Report'
import { WorkList } from '@/features/operations/WorkList'
import { useQuick } from '@/features/quick/QuickActions'
import { showError, useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatClock } from '@/lib/format'
import type { Tone } from '@/lib/labels'
import { cn, copyText } from '@/lib/utils'
import type { Run, RunStep } from '@/types/operations'

const LOOK: Record<RunStep['status'], [LucideIcon, Tone, string]> = {
  pending: [CircleDashed, 'neutral', 'Chưa tới'],
  running: [LoaderCircle, 'info', 'Đang chạy'],
  waiting: [Hand, 'warn', 'Chờ bạn'],
  done: [Check, 'good', 'Xong'],
  skipped: [SkipForward, 'neutral', 'Bỏ qua'],
  failed: [TriangleAlert, 'bad', 'Lỗi'],
}
interface Act { action: string; step: string; picks?: number[]; item?: string; text?: string }

export function RunDetail({ id }: { id: number }) {
  const { at } = useZone()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [all, setAll] = useState(false)
  const query = useQuery({
    queryKey: ['automation', 'run', id],
    queryFn: () => api.get<Run>(`/automation/runs/${id}`),
    refetchInterval: ({ state }) => (state.data?.status === 'running' ? 1500 : state.data?.status === 'waiting' ? 5000 : false),
  })
  const act = useAction(({ action, ...body }: Act) => api.post<Run>(`/automation/runs/${id}/${action}`, body), { refresh: ['automation', 'workbench', 'tasks', 'videos', 'clips', 'ideas', 'content'] })
  const remove = useAction(() => api.delete(`/automation/runs/${id}`), { success: 'Đã xóa quy trình.', refresh: ['automation', 'workbench'], onDone: () => void navigate('/automation') })
  const run = query.data
  if (query.error && !run) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  if (!run) return <RowsSkeleton />
  const active = run.status === 'running' || run.status === 'waiting'
  const current = run.steps.find((s) => !['done', 'skipped'].includes(s.status))
  const open = active || run.status === 'failed' ? current : undefined
  const cancel = async () => {
    if (await confirm({ title: 'Dừng quy trình này?', body: 'Tác vụ đang chạy của quy trình bị hủy. Clip, ý tưởng và video đã tạo vẫn còn. Quy trình đã dừng thì không chạy tiếp được.', action: 'Dừng quy trình', danger: true })) act.mutate({ action: 'cancel', step: '' })
  }
  const destroy = async () => {
    if (await confirm({ title: 'Xóa quy trình này?', body: 'Chỉ xóa nhật ký của quy trình. Clip, ý tưởng và video đã tạo vẫn còn.', action: 'Xóa', danger: true })) remove.mutate(undefined)
  }
  return (
    <>
      <Link to="/automation" className="mb-3 inline-flex items-center gap-1 text-support text-muted hover:text-ink"><ArrowLeft size={14} /> Mọi quy trình</Link>
      <PageHeader title={run.name} note={`Bắt đầu ${at(run.created_at)}`}
        actions={<><StatusBadge status={run.status === 'waiting' ? 'waiting_user' : run.status} />{active || run.status === 'failed' ? <Button icon={Ban} loading={act.isPending && act.variables?.action === 'cancel'} onClick={() => void cancel()}>Dừng</Button> : null}{!active && <Button variant="danger" icon={Trash2} onClick={() => void destroy()}>Xóa</Button>}</>} />
      <div className="workspace-panel mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-panel px-5 py-3.5 shadow-card">
        <p className="min-w-0 text-support"><span className="font-semibold tabular-nums">{run.done}/{run.total} bước</span>{open && <span className="text-muted">, đang ở: {open.label}</span>}</p>
        <div className="min-w-48 flex-1"><Progress value={run.total ? run.done / run.total : 0} label="Tiến độ quy trình" /></div>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel title="Các bước" flush>
          <ol className="px-3 py-3 sm:px-4">
            {run.steps.map((s, index) => {
              const [Icon, tone, label] = LOOK[s.status]
              const text = s.error || s.message
              return (
                <li key={s.id} aria-current={s === open ? 'step' : undefined} className={cn('relative rounded-xl border border-transparent px-2.5 py-3', s === open && 'border-line-strong bg-raised/40', s === open && s.status === 'waiting' && 'border-warn/40 bg-warn/5', s === open && s.status === 'failed' && 'border-bad/40 bg-bad/5')}>
                  {/* The rail is solid up to where the run has got to. */}
                  {index < run.steps.length - 1 && <span aria-hidden className={cn('absolute -bottom-3 left-[1.5rem] top-[2.9rem] border-l border-dashed border-line-strong', s.status === 'done' && 'border-solid border-good/60')} />}
                  <div className="flex items-start gap-3">
                    <span aria-hidden className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', tints[tone], s.status === 'pending' && 'border border-line-strong bg-panel')}><Icon size={15} className={cn(s.status === 'running' && 'animate-spin')} /></span>
                    <div className="min-w-0 flex-1 pt-1">
                      <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className={cn('font-medium', s.status === 'pending' && 'text-muted')}>{s.label}</span><span className={cn('text-xs font-medium', tones[tone])}>{label}</span></p>
                      {(text || s === open) && <p className={cn('mt-0.5 text-support [overflow-wrap:anywhere]', s.error ? 'text-bad' : 'text-muted')}>{text || s.note}</p>}
                      {s === open && <Current key={s.id + s.attempts} run={run} step={s} busy={act.isPending} onAct={(a) => act.mutateAsync({ ...a, step: s.id })} />}
                      {s.report && <div className="mt-3"><ReportView report={s.report} /></div>}
                      {s.todo && s.todo.length > 0 && <div className="mt-3 overflow-hidden rounded-lg border"><WorkList items={s.todo} /></div>}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </Panel>
        <div className="min-w-0 space-y-5">
          {run.ideas.length > 0 && <Panel title="Ý tưởng" flush><ul className="divide-y">{run.ideas.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3"><span className="min-w-0 truncate">{i.title}</span><span className="shrink-0 text-support text-muted">{i.video_id ? 'Có video' : 'Chưa có video'}</span></li>)}</ul></Panel>}
          {run.videos.length > 0 && <Panel title="Video" flush><ul className="divide-y">{run.videos.map((v) => <li key={v.id}><Link to={`/studio/${v.id}?panel=publish`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-raised"><span className="min-w-0 truncate">{v.name}</span><StatusBadge status={v.status} /></Link></li>)}</ul></Panel>}
          <Panel title="Nhật ký" flush>
            <ol className="divide-y">
              {run.log.slice(0, all ? undefined : 12).map((l, i) => <li key={`${l.at}-${i}`} className="px-5 py-2.5 text-support"><span className={cn('[overflow-wrap:anywhere]', l.level === 'error' && 'text-bad')}>{l.text}</span><span className="block text-xs text-muted">{at(l.at)}</span></li>)}
            </ol>
            {run.log.length > 12 && !all && <div className="border-t p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setAll(true)}>Xem đủ {run.log.length} dòng</Button></div>}
          </Panel>
        </div>
      </div>
    </>
  )
}

/** What the user can do about the step the run stands on. */
function Current({ run, step, busy, onAct }: { run: Run; step: RunStep; busy: boolean; onAct: (act: Omit<Act, 'step'>) => Promise<unknown> }) {
  const quick = useQuick()
  const [picks, setPicks] = useState<number[]>([])
  const [answering, setAnswering] = useState<RunStep['items'][number] | null>(null)
  // The action has already shown the reason for a failure.
  const go = (act: Omit<Act, 'step'>) => void onAct(act).catch(() => undefined)
  const choosing = run.proposals.length > 0
  const open = step.items.filter((i) => i.status === 'needs_answer')
  const waiting = step.status === 'waiting'
  return (
    <div className="mt-3 space-y-3">
      {choosing && (
        <fieldset className="space-y-3 rounded-lg border bg-panel p-3.5">
          <legend className="px-1 text-support text-muted">Đã chọn {picks.length}/{run.proposals.length}</legend>
          {run.proposals.map((p, i) => <Checkbox key={i} label={p.title} hint={[p.start != null && `${formatClock(p.start)} đến ${formatClock(p.end!)}`, p.detail].filter(Boolean).join('. ')} checked={picks.includes(i)} onChange={(on) => setPicks(on ? [...picks, i] : picks.filter((x) => x !== i))} />)}
        </fieldset>
      )}
      {open.length > 0 && (
        <ul className="divide-y rounded-lg border bg-panel">
          {open.map((i) => <li key={i.key} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"><span className="min-w-0 flex-1 basis-40"><span className="block truncate font-medium">{i.label}</span><span className="block text-xs text-muted [overflow-wrap:anywhere]">{i.error}</span></span><Button size="sm" icon={ClipboardPaste} onClick={() => setAnswering(i)}>Dán câu trả lời</Button></li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {waiting && choosing && <Button size="sm" variant="primary" icon={Check} disabled={!picks.length} loading={busy} onClick={() => go({ action: 'continue', picks })}>Dùng {picks.length} mục đã chọn</Button>}
        {waiting && step.id === 'review' && run.videos.some((v) => v.status !== 'approved') && <Button size="sm" variant="primary" asChild><Link to={`/studio/${run.videos.find((v) => v.status !== 'approved')!.id}?panel=publish`}>Mở video để duyệt</Link></Button>}
        {waiting && step.id === 'schedule' && <Button size="sm" variant="primary" onClick={() => quick.schedule()}>Lên lịch</Button>}
        {waiting && step.id === 'media' && <Button size="sm" variant="primary" asChild><Link to="/ideas">Mở Ý tưởng</Link></Button>}
        {waiting && step.id === 'report' && <Button size="sm" variant="primary" asChild><Link to="/affiliate?tab=reports">Nhập báo cáo</Link></Button>}
        {waiting && step.id === 'transcript' && <Button size="sm" variant="primary" asChild><Link to={`/studio/${String(run.input.video_id)}?panel=subtitles`}>Nhập phụ đề</Link></Button>}
        {waiting && step.can_continue && !choosing && <Button size="sm" icon={ArrowRight} loading={busy} onClick={() => go({ action: 'continue' })}>{step.id === 'review' ? 'Đi tiếp với video đã duyệt' : 'Đi tiếp với ý tưởng đã có video'}</Button>}
        {open.length > 0 && <Button size="sm" icon={RotateCw} disabled={busy} onClick={() => go({ action: 'ask_again' })}>Hỏi lại Ollama</Button>}
        {step.status === 'failed' && <Button size="sm" variant="primary" icon={RotateCw} loading={busy} onClick={() => go({ action: 'retry' })}>Thử lại</Button>}
        {step.can_skip && <Button size="sm" variant="ghost" icon={SkipForward} disabled={busy} onClick={() => go({ action: 'skip' })}>Bỏ qua bước này</Button>}
      </div>
      {answering && <AnswerDialog run={run.id} item={answering} busy={busy} onClose={() => setAnswering(null)} onSave={(text) => onAct({ action: 'answer', item: answering.key, text }).then(() => setAnswering(null), () => undefined)} />}
    </div>
  )
}

function AnswerDialog({ run, item, busy, onClose, onSave }: { run: number; item: { key: string; label: string }; busy: boolean; onClose: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState('')
  const built = useQuery({ queryKey: ['automation', 'prompt', run, item.key], queryFn: () => api.get<{ prompt: string; json: boolean }>(`/automation/runs/${run}/prompt`, { item: item.key }) })
  const paste = async () => {
    try {
      setText(await navigator.clipboard.readText())
    } catch {
      showError(new Error('Trình duyệt không cho đọc bộ nhớ tạm. Bấm vào ô rồi nhấn Ctrl + V.'))
    }
  }
  return (
    <Dialog open onClose={onClose} size="lg" title={item.label} footer={<><Button onClick={onClose}>Quay lại</Button><Button variant="primary" disabled={!text.trim()} loading={busy} onClick={() => onSave(text)}>Dùng câu trả lời</Button></>}>
      <div className="space-y-4">
        {built.error && <Notice tone="bad">{built.error.message}</Notice>}
        <Field label="Prompt" hint="Sao chép sang ChatGPT, Claude, Gemini hoặc AI khác."><Textarea rows={8} readOnly className="text-xs" value={built.data?.prompt ?? ''} /></Field>
        <Button icon={Copy} disabled={!built.data} onClick={() => void copyText(built.data!.prompt, 'Đã sao chép prompt.')}>Sao chép prompt</Button>
        <Field label="Câu trả lời của AI"><Textarea rows={8} className="text-xs" value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <Button icon={ClipboardPaste} onClick={() => void paste()}>Dán</Button>
      </div>
    </Dialog>
  )
}
