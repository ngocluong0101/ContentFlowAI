/**
 * Template + context + product -> final prompt -> external AI or local model -> reviewed fields.
 * Used by the AI Assistant page, the Studio and Analytics. Lays itself out in two columns when it is wide.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Check, ClipboardPaste, Copy, ExternalLink, RotateCw, Square, Wand2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { PromptEditor } from '@/components/PromptEditor'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Segmented, Select, Textarea } from '@/components/ui/form'
import { showError, useAccounts, useAction, useDebounced, useSettings } from '@/hooks/data'
import { api, streamGenerate } from '@/lib/api'
import { FIELD_LABELS } from '@/lib/labels'
import { cn, copyText } from '@/lib/utils'
import type { Content, Context, ModelList, Paged, Parsed, Product, Prompt, PromptMeta, Rendered } from '@/types'

type Mode = 'external' | 'local'

const CHATS: [string, string][] = [
  ['ChatGPT', 'https://chatgpt.com/'],
  ['Claude', 'https://claude.ai/new'],
  ['Gemini', 'https://gemini.google.com/app'],
]

export function AiWorkbench(props: {
  videoId: number | null
  content: Content | null
  /** Resolves once the chosen fields are stored. */
  onApply?: (fields: Partial<Content>) => Promise<void>
  category?: string
  /** Hides the local-model choice where another screen already offers it. */
  externalOnly?: boolean
}) {
  const { videoId, content } = props
  const settings = useSettings().data?.values
  const prompts = useQuery({ queryKey: ['prompts'], queryFn: () => api.get<Prompt[]>('/prompts') }).data
  const meta = useQuery({ queryKey: ['prompt-meta'], queryFn: () => api.get<PromptMeta>('/prompts/meta'), staleTime: Infinity }).data
  const contexts = useQuery({ queryKey: ['contexts'], queryFn: () => api.get<Context[]>('/contexts') }).data
  const products = useQuery({
    queryKey: ['products', 'picker'],
    queryFn: () => api.get<Paged<Product>>('/affiliate/products', { active: true, page_size: 200 }),
  }).data?.items
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected')

  const [mode, setMode] = useState<Mode>('external')
  const [templateId, setTemplateId] = useState<number | null>(null)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [contextIds, setContextIds] = useState<number[]>([])
  const [productId, setProductId] = useState<number | null>(null)
  const [variables, setVariables] = useState<Record<string, string>>({})
  const [edited, setEdited] = useState<string | null>(null)
  const [result, setResult] = useState('')
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [running, setRunning] = useState(false)
  const [local, setLocal] = useState<{ model: string; temperature: number; system: string } | null>(null)
  const abort = useRef<AbortController>(undefined)

  useEffect(() => {
    if (prompts?.length && templateId === null) {
      const saved = prompts.find((p) => p.id === content?.prompt_template_id)
      const pinned = prompts.find((p) => videoId !== null && p.video_id === videoId)
      const wanted = prompts.find((p) => p.category === (props.category ?? 'caption'))
      setTemplateId((saved ?? pinned ?? wanted ?? prompts[0]).id)
    }
  }, [prompts, templateId, content?.prompt_template_id, videoId, props.category])
  useEffect(() => {
    if (accounts?.length && accountId === null)
      setAccountId(content?.target_account_ids[0] ?? accounts.find((a) => a.is_default)?.id ?? accounts[0].id)
  }, [accounts, accountId, content?.target_account_ids])
  useEffect(() => {
    if (settings && !local)
      setLocal({ model: settings.ollama_model, temperature: settings.ai_temperature, system: settings.ai_system_prompt })
  }, [settings, local])
  useEffect(() => () => abort.current?.abort(), [])

  const typed = useDebounced(variables)
  const request = {
    template_id: templateId,
    video_id: videoId,
    account_id: accountId,
    context_ids: contextIds,
    product_ids: productId ? [productId] : [],
    variables: typed,
  }
  const rendered = useQuery({
    queryKey: ['render', request, content?.updated_at],
    queryFn: () => api.post<Rendered>('/prompts/render', request),
    enabled: templateId !== null,
    placeholderData: (previous) => previous,
  }).data
  const prompt = edited ?? rendered?.text ?? ''
  const template = prompts?.find((p) => p.id === templateId)

  const parse = useAction((text: string) => api.post<Parsed>('/ai/import-result', { text }), { onDone: setParsed })
  const copy = async () => {
    if (!(await copyText(prompt, 'Đã sao chép prompt.', 'Dán vào ChatGPT, Claude hoặc Gemini, rồi mang kết quả về đây.'))) return
    void api.post('/ai/runs', { prompt, video_id: videoId, template_id: templateId }).catch(() => undefined)
  }
  const generate = async () => {
    if (!local) return
    abort.current = new AbortController()
    setRunning(true)
    setResult('')
    setParsed(null)
    try {
      await streamGenerate(
        { prompt, ...local, json_output: false, video_id: videoId, template_id: templateId },
        (piece) => setResult((text) => text + piece),
        abort.current.signal,
      )
    } catch (error) {
      if (!abort.current.signal.aborted) showError(error)
    } finally {
      setRunning(false)
    }
  }
  const pinned = contexts?.filter((c) => (c.scope === 'video' && c.video_id === videoId) || (c.scope === 'page' && c.account_id === accountId))
  // A hand-edited prompt no longer depends on the template's variables.
  const missing = edited === null ? (rendered?.missing_required ?? []) : []

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) return void toast.info('Bộ nhớ tạm đang trống.')
      receive(text)
    } catch {
      toast.error('Trình duyệt không cho đọc bộ nhớ tạm.', { description: 'Bấm vào ô kết quả rồi nhấn Ctrl + V.' })
    }
  }
  /** Reading never writes anything, so pasted text can be parsed at once. */
  const receive = (text: string) => {
    setResult(text)
    setParsed(null)
    if (props.onApply && text.trim()) parse.mutate(text)
  }
  const blanks = [...missing, ...(rendered?.missing_optional ?? [])]
  const asked = (template?.variables ?? []).filter((v) => !AUTOMATIC.includes(v) && (blanks.includes(v) || variables[v]))
  const shared = contexts?.filter((c) => c.scope === 'library') ?? []

  return (
    <div className="workbench">
      <div className="workbench-grid space-y-7">
        <Step number={1} title="Dựng prompt" note={template?.description}>
          <Field label="Mẫu prompt">
            <Select value={templateId ?? ''} onChange={(e) => (setTemplateId(Number(e.target.value)), setEdited(null))} options={(prompts ?? []).map((p) => [p.id, p.name])} />
          </Field>
          {Boolean(accounts?.length || products?.length) && (
            <div className="grid gap-4 sm:grid-cols-2">
              {Boolean(accounts?.length) && (
                <Field label="Ngữ cảnh của Page">
                  <Select value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value) || null)} options={[['', 'Không dùng'], ...accounts!.map((a) => [a.id, a.name] as [number, string])]} />
                </Field>
              )}
              {Boolean(products?.length) && (
                <Field label="Sản phẩm">
                  <Select
                    value={productId ?? ''}
                    onChange={(e) => setProductId(Number(e.target.value) || null)}
                    options={[['', content?.product_ids.length ? 'Theo video' : 'Không chọn'], ...products!.map((p) => [p.id, p.name] as [number, string])]}
                  />
                </Field>
              )}
            </div>
          )}
          {(shared.length > 0 || Boolean(pinned?.length)) && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-support font-medium text-muted">Ngữ cảnh dùng thêm</legend>
              {shared.map((c) => (
                <Checkbox key={c.id} label={c.name} checked={contextIds.includes(c.id)} onChange={(on) => setContextIds((ids) => (on ? [...ids, c.id] : ids.filter((id) => id !== c.id)))} />
              ))}
              {Boolean(pinned?.length) && <p className="text-xs text-muted">Tự kèm theo: {pinned!.map((c) => c.name).join(', ')}</p>}
            </fieldset>
          )}
          {asked.length > 0 && edited === null && (
            <div className="grid gap-3 rounded-lg border bg-canvas/50 p-3.5 sm:grid-cols-2">
              <p className="text-support text-muted sm:col-span-2">Biến chưa có dữ liệu. Điền thêm hoặc bỏ trống biến không bắt buộc.</p>
              {asked.map((name) => (
                <Field key={name} label={`${meta?.variables[name] ?? name}${template!.required_variables.includes(name) ? ' (bắt buộc)' : ''}`}>
                  <Input value={variables[name] ?? ''} onChange={(e) => setVariables({ ...variables, [name]: e.target.value })} />
                </Field>
              ))}
            </div>
          )}
          {missing.length > 0 && (
            <Notice tone="warn" title="Prompt còn thiếu thông tin bắt buộc">
              {missing.map((name) => meta?.variables[name] ?? name).join(', ')}
              {missing.includes('analytics_data') && '. Hãy cập nhật số liệu ở trang Phân tích trước.'}
              {missing.includes('product_name') && '. Chọn một sản phẩm ở trên.'}
            </Notice>
          )}
          {Boolean(rendered?.unknown.length) && <Notice tone="warn">Biến không tồn tại: {rendered!.unknown.join(', ')}</Notice>}
          <Field label="Prompt hoàn chỉnh" hint={edited !== null ? 'Bạn đang dùng bản đã sửa tay; đổi ngữ cảnh sẽ không cập nhật bản này.' : `${prompt.length.toLocaleString('vi-VN')} ký tự, có thể sửa trước khi dùng`}>
            <PromptEditor rows={12} value={prompt} onChange={(e) => setEdited(e.target.value)} />
          </Field>
          {edited !== null && <Button size="sm" variant="ghost" icon={RotateCw} onClick={() => setEdited(null)}>Dựng lại từ mẫu</Button>}
        </Step>

        <div className="space-y-7 border-t pt-7">
          <Step number={2} title={mode === 'external' ? 'Chạy bằng AI bên ngoài' : 'Chạy trên máy'}>
            {!props.externalOnly && <Segmented className="flex" label="Cách chạy prompt" value={mode} onChange={setMode} options={[{ value: 'external', label: 'AI bên ngoài' }, { value: 'local', label: 'AI trên máy' }]} />}
            {mode === 'external' ? (
              <>
                <Button variant="primary" icon={Copy} className="w-full" disabled={!prompt || missing.length > 0} onClick={() => void copy()}>Sao chép prompt</Button>
                <p className="flex flex-wrap items-center gap-x-1 gap-y-1 text-support text-muted">
                  Rồi dán vào
                  {CHATS.map(([name, url]) => (
                    <a key={name} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium text-ink transition-colors hover:bg-raised">
                      {name} <ExternalLink size={12} className="text-muted" />
                    </a>
                  ))}
                </p>
              </>
            ) : (
              local && <LocalControls value={local} onChange={setLocal} running={running} hasResult={Boolean(result)} disabled={!prompt || missing.length > 0} onRun={() => void generate()} onStop={() => abort.current?.abort()} />
            )}
          </Step>
          <Step number={3} title={mode === 'external' ? 'Mang kết quả về' : 'Kết quả'}>
            <Field label={mode === 'external' ? 'Dán kết quả từ AI' : 'Văn bản do mô hình viết'} hint="Nhận văn bản thường, JSON hoặc JSON trong khối mã Markdown">
              <Textarea
                rows={7}
                value={result}
                readOnly={running}
                aria-live="polite"
                onChange={(e) => (setResult(e.target.value), setParsed(null))}
                onPaste={(e) => {
                  // Only a paste into an empty box is a whole answer; anything else is an edit.
                  if (result.trim()) return
                  e.preventDefault()
                  receive(e.clipboardData.getData('text'))
                }}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              {mode === 'external' && <Button icon={ClipboardPaste} onClick={() => void paste()}>Dán từ bộ nhớ tạm</Button>}
              {result && !running && <Button icon={Copy} onClick={() => void copyText(result, 'Đã sao chép kết quả.')}>Sao chép kết quả</Button>}
              {props.onApply && <Button variant={parsed || !result.trim() ? 'secondary' : 'primary'} icon={Wand2} disabled={!result.trim() || running} loading={parse.isPending} onClick={() => parse.mutate(result)}>Đọc kết quả</Button>}
            </div>
          </Step>
          {parsed && content && props.onApply && (
            <ReviewFields
              key={JSON.stringify(parsed.fields)}
              parsed={parsed}
              content={content}
              onApply={async (fields) => {
                await props.onApply!(fields)
                setParsed(null)
              }}
              onDiscard={() => setParsed(null)}
            />
          )}
        </div>
      </div>
    </div>
  )
}

/** Filled by the app itself, so there is no point in asking for them. */
const AUTOMATIC = ['analytics_data', 'page_context', 'external_context']

const Step = ({ number, title, note, children }: { number: number; title: string; note?: string; children: ReactNode }) => (
  <section className="space-y-4">
    <div className="flex items-start gap-3">
      <span aria-hidden className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold tabular-nums text-accent-soft">{number}</span>
      <div className="min-w-0">
        <h3 className="text-base font-semibold leading-6">{title}</h3>
        {note && <p className="mt-0.5 text-support text-muted">{note}</p>}
      </div>
    </div>
    {children}
  </section>
)

interface LocalOptions {
  model: string
  temperature: number
  system: string
}

function LocalControls(props: {
  value: LocalOptions
  onChange: (value: LocalOptions) => void
  running: boolean
  hasResult: boolean
  disabled: boolean
  onRun: () => void
  onStop: () => void
}) {
  const { value, onChange } = props
  const models = useQuery({ queryKey: ['models'], queryFn: () => api.get<ModelList>('/ai/models') })
  const list = models.data
  const model = value.model || list?.models[0]?.name || ''
  useEffect(() => {
    if (!value.model && model) onChange({ ...value, model })
  }, [value, model, onChange])
  if (list && !list.available)
    return (
      <Notice tone="warn" title={list.message}>
        {list.hint}
        <div className="mt-2"><Button size="sm" icon={RotateCw} loading={models.isFetching} onClick={() => void models.refetch()}>Kiểm tra lại</Button></div>
      </Notice>
    )
  if (list && !list.models.length)
    return <Notice tone="warn" title="Ollama chưa có mô hình nào">Ứng dụng không tự tải mô hình. Hãy chạy lệnh ollama pull với mô hình bạn chọn.</Notice>
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Mô hình">
          <Select value={model} onChange={(e) => onChange({ ...value, model: e.target.value })} options={(list?.models ?? []).map((m) => [m.name, m.parameters ? `${m.name} (${m.parameters})` : m.name])} />
        </Field>
        <Field label={`Độ sáng tạo: ${value.temperature}`} hint="Thấp thì ổn định, cao thì đa dạng">
          <input type="range" min={0} max={1.5} step={0.1} value={value.temperature} onChange={(e) => onChange({ ...value, temperature: Number(e.target.value) })} className="h-9 w-full" />
        </Field>
      </div>
      <details>
        <summary className="cursor-pointer text-xs font-medium text-muted">System prompt</summary>
        <Textarea aria-label="System prompt" className="mt-2" rows={4} value={value.system} onChange={(e) => onChange({ ...value, system: e.target.value })} />
      </details>
      {props.running ? (
        <Button icon={Square} onClick={props.onStop}>Dừng</Button>
      ) : (
        <Button variant="primary" icon={props.hasResult ? RotateCw : Wand2} disabled={props.disabled || !model} onClick={props.onRun}>
          {props.hasResult ? 'Tạo lại' : 'Tạo nội dung'}
        </Button>
      )}
    </div>
  )
}

const show = (value: unknown) => (Array.isArray(value) ? value.join(' ') : String(value ?? ''))

export function ReviewFields(props: { parsed: Parsed; content: Content; onApply: (fields: Partial<Content>) => Promise<void>; onDiscard: () => void }) {
  const { parsed, content } = props
  const current = content as unknown as Record<string, unknown>
  const names = Object.keys(parsed.fields)
  // Empty fields are preselected; anything that would overwrite existing text is opt-in.
  const [chosen, setChosen] = useState<string[]>(() => names.filter((name) => !show(current[name]).trim()))
  const [view, setView] = useState<'compare' | 'json'>('compare')
  const [busy, setBusy] = useState(false)
  if (parsed.format === 'invalid_json')
    return (
      <Notice tone="bad" title="JSON chưa đúng định dạng">
        {parsed.json_error}. Sửa trực tiếp trong ô kết quả rồi đọc lại, hoặc yêu cầu AI trả lại JSON hợp lệ.
      </Notice>
    )
  if (!names.length) return <Notice tone="warn" title="Không tìm thấy trường nào để điền">{parsed.warnings.join(' ')}</Notice>
  const apply = async () => {
    setBusy(true)
    try {
      await props.onApply(Object.fromEntries(chosen.map((name) => [name, parsed.fields[name]])))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="animate-fade-in overflow-hidden rounded-xl border border-accent/50" aria-label="Xem trước kết quả">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-accent/5 px-4 py-2.5">
        <h3 className="font-semibold">Chọn trường muốn ghi</h3>
        <Segmented label="Cách xem kết quả" className="h-8" value={view} onChange={setView} options={[{ value: 'compare', label: 'So sánh' }, { value: 'json', label: 'JSON' }]} />
      </div>
      {parsed.warnings.length > 0 && <div className="space-y-2 border-b p-4">{parsed.warnings.map((warning) => <Notice key={warning} tone="warn">{warning}</Notice>)}</div>}
      {view === 'json' ? (
        <pre className="max-h-96 overflow-auto bg-canvas p-4 text-xs leading-relaxed">{JSON.stringify(parsed.fields, null, 2)}</pre>
      ) : (
        <ul className="divide-y">
          {names.map((name) => {
            const before = show(current[name]).trim()
            const after = show(parsed.fields[name])
            return (
              <li key={name} className="space-y-2.5 px-4 py-3.5">
                <Checkbox
                  label={FIELD_LABELS[name] ?? name}
                  hint={!before ? 'Đang trống' : before === after.trim() ? 'Giống nội dung hiện có' : 'Sẽ ghi đè nội dung hiện có'}
                  checked={chosen.includes(name)}
                  onChange={(on) => setChosen((list) => (on ? [...list, name] : list.filter((n) => n !== name)))}
                />
                <div className={cn('grid items-stretch gap-2 text-support', before && 'sm:grid-cols-[1fr_auto_1fr]')}>
                  {before && (
                    <>
                      <p className="whitespace-pre-wrap rounded-lg bg-canvas px-3 py-2 text-muted [overflow-wrap:anywhere]"><span className="mb-1 block text-micro font-medium">Hiện tại</span>{before}</p>
                      <ArrowRight size={14} className="hidden self-center text-faint sm:block" aria-hidden />
                    </>
                  )}
                  <p className="whitespace-pre-wrap rounded-lg bg-accent/10 px-3 py-2 [overflow-wrap:anywhere]">{before && <span className="mb-1 block text-micro font-medium text-accent-soft">Mới</span>}{after}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-2 border-t bg-canvas/50 px-4 py-3">
        <Button variant="primary" icon={Check} disabled={!chosen.length} loading={busy} onClick={() => void apply()}>Ghi {chosen.length} trường</Button>
        <Button onClick={() => setChosen(chosen.length === names.length ? [] : names)}>{chosen.length === names.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}</Button>
        <Button variant="ghost" className="ml-auto" onClick={props.onDiscard}>Bỏ qua</Button>
      </div>
    </section>
  )
}
