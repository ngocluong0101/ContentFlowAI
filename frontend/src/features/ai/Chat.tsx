/**
 * Conversation with the local model. Attached data travels with every question, after the user's own words.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, Download, Trash2, BookText, Bot, ChevronDown, Copy, Cpu, Eraser, FileInput, Film, RotateCw, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, Notice, Skeleton, StatusBadge } from '@/components/ui/display'
import { Checkbox, Chip, Field, Segmented, Select, Textarea } from '@/components/ui/form'
import { Popover, Tip, useConfirm } from '@/components/ui/overlay'
import { ReviewFields } from '@/features/ai/AiWorkbench'
import { showError, useAction, useSettings, useZone } from '@/hooks/data'
import { useModels } from '@/hooks/system'
import { api, ApiError, streamGenerate } from '@/lib/api'
import { cn, copyText, downloadText } from '@/lib/utils'
import type { Content, Context, Parsed, Prompt, PromptMeta, Rendered, Run, Video } from '@/types'
import type { Conversation } from '@/types/centers'

interface Turn {
  question: string
  /** Exactly what the model received. */
  prompt: string
  answer: string
  model: string
  state: 'running' | 'done' | 'stopped' | 'failed'
  error?: string
}

const SEPARATOR = '\n\n---\nDữ liệu tham khảo:\n'
const VIDEO_DATA = 'Tiêu đề video: {{video_title}}\nThời lượng: {{video_duration}}\nChủ đề: {{topic}}\nCaption hiện tại: {{caption}}\nTranscript: {{video_transcript}}'
const SUGGESTED = ['hook', 'caption', 'title', 'topic', 'script', 'hashtag']
const HISTORY_LIMIT = 10

const toTurn = (run: Run): Turn => ({ question: run.prompt.split(SEPARATOR)[0], prompt: run.prompt, answer: run.result, model: run.model, state: run.status === 'succeeded' ? 'done' : run.status === 'failed' ? 'failed' : 'stopped', error: run.error })

function restore(): Turn[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem('assistant-chat') ?? '[]') as Turn[]
    return saved.map((t) => (t.state === 'running' ? { ...t, state: 'stopped' } : t))
  } catch {
    return []
  }
}

export function Chat({ video, content, onApply }: { video: Video | undefined; content: Content | null; onApply: (fields: Partial<Content>) => Promise<void> }) {
  const client = useQueryClient()
  const settings = useSettings().data?.values
  const models = useModels()
  const contexts = useQuery({ queryKey: ['contexts'], queryFn: () => api.get<Context[]>('/contexts') }).data
  const prompts = useQuery({ queryKey: ['prompts'], queryFn: () => api.get<Prompt[]>('/prompts') }).data
  const meta = useQuery({ queryKey: ['prompt-meta'], queryFn: () => api.get<PromptMeta>('/prompts/meta'), staleTime: Infinity }).data
  const [turns, setTurns] = useState<Turn[]>(restore)
  const [conversation, setConversation] = useState(() => sessionStorage.getItem('assistant-conversation') || crypto.randomUUID())
  const [text, setText] = useState('')
  /** Variables the text already holds because it came from a template. */
  const [carried, setCarried] = useState<string[] | null>(null)
  const [contextIds, setContextIds] = useState<number[]>([])
  const [picked, setPicked] = useState('')
  const [heat, setHeat] = useState<number | null>(null)
  const [system, setSystem] = useState<string | null>(null)
  const abort = useRef<AbortController>(undefined)
  const list = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const input = useRef<HTMLTextAreaElement>(null)

  const names = models.data?.models.map((m) => m.name) ?? []
  const model = [picked, settings?.ollama_model ?? '', names[0] ?? ''].find((name) => names.includes(name)) ?? ''
  const temperature = heat ?? settings?.ai_temperature ?? 0.7
  const running = turns.at(-1)?.state === 'running'
  const usable = contexts?.filter((c) => c.scope !== 'video' || c.video_id === video?.id) ?? []
  const attached = contextIds.filter((id) => usable.some((c) => c.id === id))
  const suggestions = SUGGESTED.map((category) => prompts?.find((p) => p.category === category)).filter((p) => p !== undefined)

  useEffect(() => sessionStorage.setItem('assistant-chat', JSON.stringify(turns.slice(-30))), [turns])
  useEffect(() => sessionStorage.setItem('assistant-conversation', conversation), [conversation])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [turns])

  const patchLast = (change: (turn: Turn) => Partial<Turn>) => setTurns((all) => all.map((t, i) => (i === all.length - 1 ? { ...t, ...change(t) } : t)))
  const run = async (before: Turn[], question: string, prompt: string) => {
    const signal = (abort.current = new AbortController()).signal
    follow.current = true
    setTurns([...before, { question, prompt, answer: '', model, state: 'running' }])
    const history = before
      .filter((t) => t.answer)
      .slice(-HISTORY_LIMIT)
      .flatMap((t) => [{ role: 'user' as const, content: t.question }, { role: 'assistant' as const, content: t.answer }])
    try {
      await streamGenerate(
        { prompt, history, model, temperature, system: system ?? settings?.ai_system_prompt ?? '', json_output: false, video_id: video?.id ?? null, template_id: null, conversation },
        (piece) => patchLast((t) => ({ answer: t.answer + piece })),
        signal,
      )
      patchLast(() => ({ state: 'done' }))
    } catch (error) {
      if (signal.aborted) patchLast(() => ({ state: 'stopped' }))
      else {
        patchLast(() => ({ state: 'failed', error: error instanceof ApiError ? `${error.message} ${error.hint}`.trim() : String(error) }))
        void models.refetch()
      }
    } finally {
      void client.invalidateQueries({ queryKey: ['runs'] })
      void client.invalidateQueries({ queryKey: ['conversations'] })
    }
  }
  const send = async () => {
    const question = text.trim()
    if (!question || running || !model) return
    const parts: string[] = []
    if (video && !carried) parts.push(VIDEO_DATA)
    if (attached.length && !carried?.includes('external_context')) parts.push('{{external_context}}')
    try {
      const data = parts.length ? (await api.post<Rendered>('/prompts/render', { body: parts.join('\n'), video_id: video?.id ?? null, context_ids: attached })).text : ''
      setText('')
      setCarried(null)
      await run(turns, question, data ? question + SEPARATOR + data : question)
    } catch (error) {
      showError(error)
    }
  }
  const suggest = useAction((id: number) => api.post<Rendered>('/prompts/render', { template_id: id, video_id: video?.id ?? null, context_ids: attached }), {
    onDone: (r) => {
      setText(r.text)
      setCarried(r.used)
      if (r.missing_required.length) toast.warning('Mẫu còn thiếu thông tin', { description: `Điền vào ô soạn: ${r.missing_required.map((v) => meta?.variables[v] ?? v).join(', ')}` })
      input.current?.focus()
    },
  })
  const open = (saved: Run) => {
    const question = saved.prompt.split(SEPARATOR)[0]
    if (saved.mode === 'external') {
      setText(question)
      setCarried([])
      return input.current?.focus()
    }
    setConversation(crypto.randomUUID())
    setTurns([toTurn(saved)])
  }
  const resume = useAction((id: string) => api.get<Run[]>('/ai/runs', { conversation: id, limit: 100 }), {
    onDone: (runs) => {
      if (!runs.length) return
      setConversation(runs[0].conversation)
      // Newest first from the server. An answer made again replaces the one before it.
      setTurns([...runs].reverse().map(toTurn).filter((t, i, all) => all[i + 1]?.prompt !== t.prompt))
    },
  })
  const fresh = () => (setTurns([]), setConversation(crypto.randomUUID()))
  const exportChat = () => downloadText('hoi-thoai-ai.md', turns.map((t) => `## ${t.question}\n\n${t.answer}\n`).join('\n'))

  const blocked = models.data && (!models.data.available || !names.length)
  return (
    <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="Hội thoại" className="flex h-[calc(100dvh-15rem)] min-h-[30rem] flex-col overflow-hidden rounded-xl border bg-panel shadow-card">
        <div className="flex shrink-0 items-center gap-3 border-b px-4 py-2.5">
          <span className="flex min-w-0 flex-1 items-center gap-2 text-support">
            <Cpu size={15} className={cn('shrink-0', model ? 'text-good' : 'text-muted')} />
            <span className="truncate">{!models.data ? 'Đang tìm mô hình' : model ? <><b className="font-semibold">{model}</b> <span className="text-muted">chạy trên máy này</span></> : 'Chưa có mô hình để chạy'}</span>
          </span>
          {turns.length > 0 && <><Button size="sm" variant="ghost" icon={Download} disabled={running} onClick={exportChat}>Xuất</Button><Button size="sm" variant="ghost" icon={Eraser} disabled={running} onClick={fresh}>Hội thoại mới</Button></>}
        </div>
        <div
          ref={list}
          onScroll={(e) => (follow.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 60)}
          className="relative min-h-0 flex-1 overflow-y-auto"
        >
          {blocked ? (
            <EmptyState icon={Bot} title={models.data!.message || 'Ollama chưa có mô hình nào'} action={<Button icon={RotateCw} loading={models.isFetching} onClick={() => void models.refetch()}>Kiểm tra lại</Button>}>
              {models.data!.hint || 'Ứng dụng không tự tải mô hình. Hãy chạy lệnh ollama pull với mô hình bạn chọn.'} Trong lúc đó bạn vẫn dùng được thẻ AI bên ngoài.
            </EmptyState>
          ) : turns.length ? (
            <ol className="divide-y">
              {turns.map((turn, index) => (
                <TurnView
                  key={index}
                  turn={turn}
                  content={content}
                  onApply={onApply}
                  onRegenerate={index === turns.length - 1 && !running && model ? () => void run(turns.slice(0, -1), turn.question, turn.prompt) : undefined}
                />
              ))}
            </ol>
          ) : (
            <div className="mx-auto max-w-2xl px-6 py-10">
              <h2 className="text-section font-semibold">{video ? `Bắt đầu với “${video.name}”` : 'Bắt đầu từ một mẫu'}</h2>
              <p className="mt-1.5 text-muted">{video ? 'Mẫu được điền sẵn dữ liệu của video, bạn sửa lại trước khi gửi.' : 'Chọn video làm việc để mẫu được điền sẵn tiêu đề, chủ đề và transcript.'}</p>
              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {!prompts && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16" />)}
                {suggestions.map((p) => (
                  <li key={p.id}>
                    <button type="button" disabled={suggest.isPending} onClick={() => suggest.mutate(p.id)} className="h-full w-full rounded-lg border bg-canvas/50 px-3.5 py-3 text-left transition-colors hover:border-line-strong hover:bg-raised/60">
                      <span className="block font-medium">{p.name}</span>
                      <span className="mt-0.5 line-clamp-2 block text-support text-muted">{p.description}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <form className="shrink-0 border-t bg-canvas/40 p-3" onSubmit={(e) => (e.preventDefault(), void send())}>
          <div className="rounded-xl border bg-canvas transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
            <textarea
              ref={input}
              rows={Math.min(10, Math.max(2, text.split('\n').length))}
              aria-label="Yêu cầu cho AI"
              placeholder="Viết yêu cầu, ví dụ: gợi ý 5 câu mở đầu dưới 12 từ"
              value={text}
              onChange={(e) => (setText(e.target.value), !e.target.value && setCarried(null))}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                e.preventDefault()
                void send()
              }}
              className="block w-full resize-none bg-transparent px-3.5 pt-3 outline-none placeholder:text-faint focus-visible:ring-0 focus-visible:ring-offset-0"
            />
            <div className="flex items-center gap-1.5 p-2">
              <Popover
                align="start"
                label="Ngữ cảnh kèm theo"
                trigger={<Button type="button" size="sm" variant="ghost" icon={BookText}>Ngữ cảnh{attached.length > 0 && ` (${attached.length})`}<ChevronDown size={13} /></Button>}
              >
                <div className="space-y-3 p-4">
                  <p className="text-support text-muted">Nội dung được chọn sẽ gửi kèm mỗi câu hỏi.</p>
                  {usable.map((c) => <Checkbox key={c.id} label={c.name} checked={contextIds.includes(c.id)} onChange={(on) => setContextIds((ids) => (on ? [...ids, c.id] : ids.filter((id) => id !== c.id)))} />)}
                  {!usable.length && <p>Chưa có ngữ cảnh nào. Thêm ở bảng bên.</p>}
                </div>
              </Popover>
              {video && <Badge icon={Film} className="min-w-0 shrink"><span className="truncate">{carried ? 'Đã điền từ mẫu' : video.name}</span></Badge>}
              <span className="flex-1" />
              {running ? (
                <Button type="button" size="sm" icon={Square} onClick={() => abort.current?.abort()}>Dừng</Button>
              ) : (
                <Tip text="Enter để gửi, Shift + Enter để xuống dòng">
                  <Button type="submit" size="sm" variant="primary" icon={ArrowUp} disabled={!text.trim() || !model}>Gửi</Button>
                </Tip>
              )}
            </div>
          </div>
        </form>
      </section>
      <aside className="flex min-h-0 flex-col gap-4 lg:h-[calc(100dvh-15rem)] lg:min-h-[30rem]">
        <section className="space-y-4 rounded-xl border bg-panel p-4 shadow-card">
          <Field label="Mô hình">
            <Select value={model} disabled={!names.length} onChange={(e) => setPicked(e.target.value)} options={names.length ? models.data!.models.map((m) => [m.name, m.parameters ? `${m.name} (${m.parameters})` : m.name]) : [['', 'Chưa có mô hình']]} />
          </Field>
          <Field label={`Độ sáng tạo: ${temperature}`} hint="Thấp thì ổn định, cao thì đa dạng">
            <input type="range" min={0} max={1.5} step={0.1} value={temperature} onChange={(e) => setHeat(Number(e.target.value))} className="w-full" />
          </Field>
          <details>
            <summary className="cursor-pointer text-support font-medium text-muted">System prompt</summary>
            <Textarea aria-label="System prompt" className="mt-2" rows={5} value={system ?? settings?.ai_system_prompt ?? ''} onChange={(e) => setSystem(e.target.value)} />
          </details>
        </section>
        <Runs videoId={video?.id ?? null} disabled={running} onOpen={open} current={conversation} onResume={(id) => resume.mutate(id)} onDeleted={(id) => id === conversation && fresh()} />
      </aside>
    </div>
  )
}

function TurnView({ turn, content, onApply, onRegenerate }: { turn: Turn; content: Content | null; onApply: (fields: Partial<Content>) => Promise<void>; onRegenerate?: () => void }) {
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const parse = useAction(() => api.post<Parsed>('/ai/import-result', { text: turn.answer }), { onDone: setParsed })
  const long = turn.question.length > 420 || turn.question.split('\n').length > 6
  const [open, setOpen] = useState(false)
  return (
    <li className="px-5 py-5">
      <div className="border-l-2 border-accent pl-3.5">
        <p className={cn('whitespace-pre-wrap font-medium [overflow-wrap:anywhere]', long && !open && 'line-clamp-4')}>{turn.question}</p>
        {long && <button type="button" className="mt-1 text-support text-accent-soft hover:underline" onClick={() => setOpen(!open)}>{open ? 'Thu gọn' : 'Xem đầy đủ'}</button>}
        {turn.prompt !== turn.question && (
          <details className="mt-1.5 text-support text-muted">
            <summary className="cursor-pointer">Dữ liệu đã gửi kèm</summary>
            <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap rounded-lg bg-canvas p-3 text-xs [overflow-wrap:anywhere]">{turn.prompt.split(SEPARATOR)[1]}</pre>
          </details>
        )}
      </div>
      <div className="mt-4 pl-4" aria-live="polite" aria-busy={turn.state === 'running'}>
        {!turn.answer && turn.state === 'running' && <p className="flex items-center gap-2 text-muted"><Cpu size={14} className="animate-pulse" /> Mô hình đang đọc yêu cầu</p>}
        <p className="max-w-prose whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{turn.answer}</p>
        {turn.state === 'failed' && <div className="mt-3"><Notice tone="bad" title="Chưa tạo được câu trả lời">{turn.error}</Notice></div>}
        {turn.state !== 'running' && (
          <div className="-ml-2 mt-3 flex flex-wrap items-center gap-1">
            {turn.answer && <Button size="sm" variant="ghost" icon={Copy} onClick={() => void copyText(turn.answer, 'Đã sao chép câu trả lời.')}>Sao chép</Button>}
            {onRegenerate && <Button size="sm" variant="ghost" icon={RotateCw} onClick={onRegenerate}>Tạo lại</Button>}
            {turn.answer && content && <Button size="sm" variant="ghost" icon={FileInput} loading={parse.isPending} onClick={() => parse.mutate(undefined)}>Ghi vào nội dung video</Button>}
            <span className="ml-auto text-xs text-muted">{turn.state === 'stopped' && 'Đã dừng giữa chừng, '}{turn.model}</span>
          </div>
        )}
        {parsed && content && (
          <div className="mt-3">
            <ReviewFields parsed={parsed} content={content} onDiscard={() => setParsed(null)} onApply={async (fields) => (await onApply(fields), setParsed(null))} />
          </div>
        )}
      </div>
    </li>
  )
}

/** Saved conversations, or every single question including prompts copied for other AI tools. */
function Runs({ videoId, disabled, onOpen, current, onResume, onDeleted }: { videoId: number | null; disabled: boolean; onOpen: (run: Run) => void; current: string; onResume: (id: string) => void; onDeleted: (id: string) => void }) {
  const confirm = useConfirm()
  const [view, setView] = useState<'chats' | 'runs'>('chats')
  const chats = useQuery({ queryKey: ['conversations'], queryFn: () => api.get<Conversation[]>('/ai/conversations') }).data
  const remove = useAction((id: string) => api.delete(`/ai/conversations/${id}`).then(() => id), { success: 'Đã xóa hội thoại.', refresh: ['conversations', 'runs'], onDone: onDeleted })
  const { at } = useZone()
  const [mine, setMine] = useState(false)
  const only = mine ? videoId : null
  const runs = useQuery({ queryKey: ['runs', only], queryFn: () => api.get<Run[]>('/ai/runs', { video_id: only, limit: 40 }) }).data
  return (
    <section aria-label="Lịch sử hỏi" className="flex min-h-48 flex-1 flex-col overflow-hidden rounded-xl border bg-panel shadow-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="sr-only">Lịch sử hỏi</h2>
        <Segmented label="Kiểu lịch sử" value={view} onChange={setView} options={[{ value: 'chats', label: 'Hội thoại' }, { value: 'runs', label: 'Từng câu' }]} />
        {view === 'runs' && videoId && <Chip on={mine} onClick={() => setMine(!mine)}>Video này</Chip>}
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto p-1.5">
        {view === 'chats' ? (!chats ? <Skeleton className="m-2 h-24" /> : chats.length ? (
          <ul>
            {chats.map((c) => (
              <li key={c.id} className={cn('flex items-center rounded-lg hover:bg-raised/70', c.id === current && 'bg-raised/70')}>
                <button type="button" disabled={disabled} onClick={() => onResume(c.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left disabled:opacity-60"><span className="line-clamp-2 text-support">{c.title}</span><span className="mt-1 block text-xs text-muted">{c.turns} câu, {at(c.last_at)}</span></button>
                <IconButton label={`Xóa hội thoại ${c.title}`} icon={Trash2} disabled={disabled} onClick={() => void confirm({ title: 'Xóa hội thoại này?', body: c.title, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(c.id))} />
              </li>
            ))}
          </ul>
        ) : <p className="px-3 py-6 text-center text-support text-muted">Hội thoại với mô hình trên máy sẽ được lưu ở đây.</p>) : !runs ? <Skeleton className="m-2 h-24" /> : runs.length ? (
          <ul>
            {runs.map((run) => (
              <li key={run.id}>
                <button type="button" disabled={disabled} onClick={() => onOpen(run)} className="w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-raised/70 disabled:opacity-60">
                  <span className="line-clamp-2 text-support">{run.prompt.split(SEPARATOR)[0]}</span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="truncate">{run.mode === 'local' ? run.model : 'AI bên ngoài'}, {at(run.created_at)}</span>
                    {['failed', 'cancelled'].includes(run.status) && <StatusBadge status={run.status} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-6 text-center text-support text-muted">Các câu hỏi và prompt đã sao chép sẽ được lưu ở đây.</p>
        )}
      </div>
    </section>
  )
}
