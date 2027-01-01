/**
 * One AI task from context to checked draft. The same steps work for an AI outside the app and for Ollama,
 * and nothing is saved until the user chooses what to keep.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery } from '@tanstack/react-query'
import { ClipboardPaste, Copy, Cpu, ExternalLink, FileInput, ScanSearch, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { showError, useAccounts, useAction, useDebounced, useSettings } from '@/hooks/data'
import { useModels } from '@/hooks/system'
import { api, streamGenerate } from '@/lib/api'
import { formatClock } from '@/lib/format'
import { copyText, downloadText } from '@/lib/utils'
import type { Paged, Product, Video } from '@/types'
import type { AiAnswer, AiTask, IdeaFields, Niche } from '@/types/centers'

const CHATS: [string, string, string][] = [['chatgpt', 'ChatGPT', 'https://chatgpt.com/'], ['claude', 'Claude', 'https://claude.ai/new'], ['gemini', 'Gemini', 'https://gemini.google.com/app']]
const SOURCES: [string, string][] = [...CHATS.map(([id, name]): [string, string] => [id, name]), ['ollama', 'Ollama trên máy'], ['other', 'AI khác']]
const LANGUAGES: [string, string][] = [['vi', 'Tiếng Việt'], ['en', 'Tiếng Anh'], ['ja', 'Tiếng Nhật'], ['ko', 'Tiếng Hàn'], ['th', 'Tiếng Thái'], ['id', 'Tiếng Indonesia'], ['zh', 'Tiếng Trung']]
const COUNTED = ['ideas', 'series', 'hooks', 'cta']

export interface TaskContext {
  video_id?: number | null
  account_id?: number | null
  niche_id?: number | null
  idea_id?: number | null
  product_ids?: number[]
}
export interface TaskResult {
  task: AiTask
  source: string
  /** Only the parts left ticked. */
  values: Record<string, unknown>
  ideas: IdeaFields[]
  videoId: number | null
}

export function TaskRunner({ only, context = {}, canUse, onUse, useLabel = 'Dùng kết quả' }: {
  only?: string[]
  context?: TaskContext
  /** Which results the surrounding screen can store. Others can still be copied. */
  canUse: (task: AiTask, videoId: number | null) => boolean
  onUse: (result: TaskResult) => Promise<unknown>
  useLabel?: string
}) {
  const settings = useSettings().data?.values
  const models = useModels().data
  const tasks = useQuery({ queryKey: ['ai-tasks'], queryFn: () => api.get<AiTask[]>('/ai/tasks'), staleTime: Infinity }).data?.filter((t) => !only || only.includes(t.id)) ?? []
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { active: true, page_size: 200 }) }).data?.items ?? []
  const niches = useQuery({ queryKey: ['niches'], queryFn: () => api.get<Niche[]>('/niches') }).data ?? []
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected') ?? []
  const [taskId, setTaskId] = useState(only?.[0] ?? 'ideas')
  const [form, setForm] = useState({ video_id: context.video_id ?? null, account_id: context.account_id ?? null, niche_id: context.niche_id ?? null, idea_id: context.idea_id ?? null, product_ids: context.product_ids ?? [], wish: '', language: 'vi', count: 5 })
  const [edited, setEdited] = useState<string | null>(null)
  const [source, setSource] = useState('chatgpt')
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState<AiAnswer | null>(null)
  const [dropped, setDropped] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [using, setUsing] = useState(false)
  const abort = useRef<AbortController>(undefined)
  useEffect(() => () => abort.current?.abort(), [])

  const task = tasks.find((t) => t.id === taskId)
  const typed = useDebounced(form)
  const built = useQuery({ queryKey: ['ai-task-prompt', taskId, typed], queryFn: () => api.post<{ prompt: string; missing: string[]; json: boolean }>(`/ai/tasks/${taskId}/prompt`, typed), enabled: Boolean(task), staleTime: 0, placeholderData: (previous) => previous })
  const prompt = edited ?? built.data?.prompt ?? ''
  const names = models?.models.map((m) => m.name) ?? []
  const model = [settings?.ollama_model ?? '', names[0] ?? ''].find((n) => names.includes(n)) ?? ''
  const set = (change: Partial<typeof form>) => (setForm({ ...form, ...change }), setEdited(null), setAnswer(null))

  const read = useAction((value: string) => api.post<AiAnswer>(`/ai/tasks/${taskId}/answer`, { text: value, video_id: form.video_id }), { onDone: (a) => (setAnswer(a), setDropped([])) })
  const receive = (value: string) => {
    setText(value)
    setAnswer(null)
    if (value.trim()) read.mutate(value)
  }
  const paste = async () => {
    try {
      const value = await navigator.clipboard.readText()
      if (value.trim()) receive(value)
      else toast.info('Bộ nhớ tạm đang trống.')
    } catch {
      toast.error('Trình duyệt không cho đọc bộ nhớ tạm.', { description: 'Bấm vào ô câu trả lời rồi nhấn Ctrl + V.' })
    }
  }
  const generate = async () => {
    const signal = (abort.current = new AbortController()).signal
    let all = ''
    setRunning(true)
    setText('')
    setAnswer(null)
    setSource('ollama')
    try {
      await streamGenerate({ prompt, model, system: settings?.ai_system_prompt ?? '', temperature: settings?.ai_temperature ?? 0.7, json_output: built.data?.json ?? false, video_id: form.video_id, template_id: null }, (piece) => setText((all += piece)), signal)
      read.mutate(all)
    } catch (error) {
      if (!signal.aborted) showError(error)
    } finally {
      setRunning(false)
    }
  }
  const keep = (id: string) => !dropped.includes(id)
  const toggle = (id: string) => (on: boolean) => setDropped(on ? dropped.filter((x) => x !== id) : [...dropped, id])
  const use = async () => {
    if (!task || !answer) return
    setUsing(true)
    try {
      await onUse({ task, source, videoId: form.video_id, values: Object.fromEntries(Object.entries(answer.values).filter(([id]) => keep(id))), ideas: answer.ideas.filter((_, i) => keep(`#${i}`)).map((idea) => ({ ...idea, source })) })
    } catch {
      // The action has already shown the reason.
    } finally {
      setUsing(false)
    }
  }
  const found = answer && (Object.keys(answer.values).length > 0 || answer.ideas.length > 0 || answer.srt)
  const left = answer ? Object.keys(answer.values).filter(keep).length + answer.ideas.filter((_, i) => keep(`#${i}`)).length : 0
  const groups = [...new Set(tasks.map((t) => t.group))]
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="min-w-0 space-y-4" aria-label="Yêu cầu">
        <Field label="Việc cần AI làm">
          <select className="field h-9" value={taskId} onChange={(e) => (setTaskId(e.target.value), setEdited(null), setAnswer(null), setText(''))}>
            {groups.map((group) => <optgroup key={group} label={group}>{tasks.filter((t) => t.group === group).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Video"><Select value={form.video_id ?? ''} onChange={(e) => set({ video_id: Number(e.target.value) || null })} options={[['', 'Không dùng'], ...videos.map((v): [number, string] => [v.id, v.name])]} /></Field>
          <Field label="Sản phẩm"><Select value={form.product_ids[0] ?? ''} onChange={(e) => set({ product_ids: e.target.value ? [Number(e.target.value), ...(taskId === 'comparison' ? form.product_ids.slice(1) : [])] : [] })} options={[['', form.video_id ? 'Theo video' : 'Không dùng'], ...products.map((p): [number, string] => [p.id, p.name])]} /></Field>
          {niches.length > 0 && <Field label="Ngách"><Select value={form.niche_id ?? ''} onChange={(e) => set({ niche_id: Number(e.target.value) || null })} options={[['', 'Không dùng'], ...niches.map((n): [number, string] => [n.id, n.name])]} /></Field>}
          {accounts.length > 0 && <Field label="Page hoặc kênh"><Select value={form.account_id ?? ''} onChange={(e) => set({ account_id: Number(e.target.value) || null })} options={[['', 'Không dùng'], ...accounts.map((a): [number, string] => [a.id, a.name])]} /></Field>}
          <Field label="Ngôn ngữ kết quả"><Select value={form.language} onChange={(e) => set({ language: e.target.value })} options={LANGUAGES} /></Field>
          {COUNTED.includes(taskId) && <Field label="Số lượng"><Input type="number" min={1} max={30} value={form.count} onChange={(e) => set({ count: Math.min(30, Math.max(1, Number(e.target.value) || 1)) })} /></Field>}
        </div>
        {taskId === 'comparison' && (
          <fieldset className="max-h-40 space-y-2 overflow-y-auto rounded-lg border p-3.5">
            <legend className="px-1 text-support text-muted">Sản phẩm để so sánh</legend>
            {products.map((p) => <Checkbox key={p.id} label={p.name} checked={form.product_ids.includes(p.id)} onChange={(on) => set({ product_ids: on ? [...form.product_ids, p.id] : form.product_ids.filter((id) => id !== p.id) })} />)}
          </fieldset>
        )}
        <Field label="Yêu cầu thêm"><Textarea rows={2} maxLength={10_000} placeholder="Ví dụ: tập trung vào người mới nấu ăn" value={form.wish} onChange={(e) => set({ wish: e.target.value })} /></Field>
        {Boolean(built.data?.missing.length) && <Notice tone="warn">Tác vụ này cần thêm {built.data!.missing.join(', ')}.</Notice>}
        <Field label="Prompt" hint="Không chứa token hay thông tin đăng nhập. Bạn sửa được trước khi sao chép."><Textarea rows={9} className="text-xs" spellCheck={false} value={prompt} onChange={(e) => setEdited(e.target.value)} /></Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={Copy} disabled={!prompt} onClick={() => void copyText(prompt, 'Đã sao chép prompt.', 'Dán vào AI bạn chọn, rồi mang câu trả lời về đây.')}>Sao chép prompt</Button>
          {running ? <Button icon={Square} onClick={() => abort.current?.abort()}>Dừng</Button> : <Button icon={Cpu} disabled={!model || !prompt} title={model || 'Ollama chưa sẵn sàng'} onClick={() => void generate()}>Chạy trên máy</Button>}
          <span className="flex flex-wrap gap-x-3 text-support">{CHATS.map(([id, name, url]) => <a key={id} href={url} target="_blank" rel="noreferrer" onClick={() => setSource(id)} className="inline-flex items-center gap-1 text-accent-soft hover:underline">{name} <ExternalLink size={12} /></a>)}</span>
        </div>
        {!model && <p className="text-xs text-muted">Ollama chưa chạy. Bạn vẫn làm được bằng AI bên ngoài.</p>}
      </section>
      <section className="min-w-0 space-y-4" aria-label="Kết quả">
        <Field label="Câu trả lời của AI"><Textarea rows={9} className="text-xs" spellCheck={false} value={text} onChange={(e) => (setText(e.target.value), setAnswer(null))} /></Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={ClipboardPaste} onClick={() => void paste()}>Dán</Button>
          <Button icon={ScanSearch} disabled={!text.trim() || running} loading={read.isPending} onClick={() => read.mutate(text)}>Kiểm tra</Button>
          <Select aria-label="Câu trả lời từ" className="ml-auto w-44" value={source} onChange={(e) => setSource(e.target.value)} options={SOURCES} />
        </div>
        {answer && (
          <div className="space-y-4 border-t pt-4" aria-live="polite">
            {answer.problems.length > 0 && <Notice tone={found ? 'warn' : 'bad'} title={found ? 'Một phần câu trả lời có vấn đề' : 'Chưa dùng được câu trả lời này'}><ul>{answer.problems.slice(0, 8).map((p, i) => <li key={i}>{[task?.fields[p.field] ?? p.field, p.message].filter(Boolean).join(': ')}</li>)}</ul></Notice>}
            {answer.ideas.map((idea, i) => <Checkbox key={i} label={idea.title} hint={[idea.series && `${idea.series}${idea.episode ? `, tập ${idea.episode}` : ''}`, idea.hook, idea.planned_on].filter(Boolean).join('. ')} checked={keep(`#${i}`)} onChange={toggle(`#${i}`)} />)}
            {Object.entries(answer.values).map(([id, value]) => (
              <div key={id} className="flex items-start gap-3">
                <Checkbox hideLabel label={`Dùng ${task?.fields[id] ?? 'câu trả lời'}`} checked={keep(id)} onChange={toggle(id)} />
                <div className="min-w-0 flex-1"><p className="text-support font-medium">{task?.fields[id] ?? 'Nội dung'}</p><p className="mt-0.5 max-h-52 overflow-y-auto whitespace-pre-wrap text-support text-muted [overflow-wrap:anywhere]">{plain(value)}</p></div>
                <Button size="sm" variant="ghost" icon={Copy} onClick={() => void copyText(plain(value), 'Đã sao chép.')}>Chép</Button>
              </div>
            ))}
            {answer.srt && <div className="space-y-3"><pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-canvas p-3 text-xs">{answer.srt}</pre><div className="flex gap-2"><Button size="sm" icon={FileInput} onClick={() => downloadText(`phu-de-${form.language}.srt`, answer.srt)}>Tải SRT</Button><Button size="sm" variant="ghost" icon={Copy} onClick={() => void copyText(answer.srt, 'Đã sao chép phụ đề.')}>Sao chép</Button></div></div>}
            {found && !answer.srt && task && canUse(task, form.video_id) && <Button variant="primary" icon={FileInput} loading={using} disabled={!left} onClick={() => void use()}>{task.result === 'ideas' ? `Lưu ${left} ý tưởng` : useLabel}</Button>}
          </div>
        )}
      </section>
    </div>
  )
}

/** Any answer field as text a person can read and paste. */
export function plain(value: unknown): string {
  if (!Array.isArray(value)) return String(value ?? '')
  return value.map((x) => (x && typeof x === 'object' ? `${formatClock((x as { at: number }).at).replace(/\.\d+$/, '')} ${(x as { title: string }).title}` : String(x))).join('\n')
}

export function TaskDialog({ title, onClose, onUse, ...props }: Parameters<typeof TaskRunner>[0] & { title: string; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} size="xl" title={title}>
      <TaskRunner {...props} onUse={async (result) => (await onUse(result), onClose())} />
    </Dialog>
  )
}
