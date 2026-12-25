/**
 * Template + context + product -> final prompt -> external AI or local model -> reviewed fields.
 * Used by the AI Assistant page and by the Studio.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { useQuery } from '@tanstack/react-query'
import { Check, Copy, RotateCw, Square, Wand2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { showError, useAccounts, useAction, useDebounced, useSettings } from '@/hooks/data'
import { api, streamGenerate } from '@/lib/api'
import { FIELD_LABELS } from '@/lib/labels'
import { cn, copyText } from '@/lib/utils'
import type { Content, Context, ModelList, Paged, Parsed, Product, Prompt, PromptMeta, Rendered } from '@/types'

type Mode = 'external' | 'local'

export function AiWorkbench(props: {
  videoId: number | null
  content: Content | null
  /** Resolves once the chosen fields are stored. */
  onApply?: (fields: Partial<Content>) => Promise<void>
  category?: string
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
    await copyText(prompt)
    toast.success('Đã sao chép prompt.', { description: 'Dán vào ChatGPT, Claude hoặc Gemini, rồi mang kết quả về đây.' })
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

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prompt" className="sm:col-span-2">
            <Select
              value={templateId ?? ''}
              onChange={(e) => (setTemplateId(Number(e.target.value)), setEdited(null))}
              options={(prompts ?? []).map((p) => [p.id, p.name])}
            />
          </Field>
          {Boolean(accounts?.length) && (
            <Field label="Ngữ cảnh của Page">
              <Select value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value) || null)} options={[['', 'Không dùng'], ...accounts!.map((a) => [a.id, a.name] as [number, string])]} />
            </Field>
          )}
          {Boolean(products?.length) && (
            <Field label="Sản phẩm" hint={content?.product_ids.length ? 'Mặc định dùng sản phẩm đã gắn với video' : undefined}>
              <Select
                value={productId ?? ''}
                onChange={(e) => setProductId(Number(e.target.value) || null)}
                options={[['', content?.product_ids.length ? 'Theo video' : 'Không chọn'], ...products!.map((p) => [p.id, p.name] as [number, string])]}
              />
            </Field>
          )}
        </div>
        {template?.description && <p className="text-xs text-muted">{template.description}</p>}
        {Boolean(contexts?.some((c) => c.scope === 'library')) && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted">Ngữ cảnh dùng thêm</legend>
            {contexts!
              .filter((c) => c.scope === 'library')
              .map((c) => (
                <Checkbox
                  key={c.id}
                  label={c.name}
                  checked={contextIds.includes(c.id)}
                  onChange={(on) => setContextIds((ids) => (on ? [...ids, c.id] : ids.filter((id) => id !== c.id)))}
                />
              ))}
          </fieldset>
        )}
        {Boolean(pinned?.length) && <p className="text-xs text-muted">Tự kèm theo: {pinned!.map((c) => c.name).join(', ')}</p>}
        {[...missing, ...(rendered?.missing_optional ?? [])].filter((v) => v !== 'analytics_data' && v !== 'page_context' && v !== 'external_context').length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {template!.variables
              .filter((v) => [...missing, ...(rendered?.missing_optional ?? [])].includes(v) || variables[v])
              .filter((v) => !['analytics_data', 'page_context', 'external_context'].includes(v))
              .map((name) => (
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
        <Field label="Prompt hoàn chỉnh" hint={edited !== null ? 'Bạn đang dùng bản đã sửa tay; đổi ngữ cảnh sẽ không cập nhật bản này.' : 'Có thể sửa trước khi dùng'}>
          <Textarea rows={10} className="font-mono text-xs leading-relaxed" value={prompt} onChange={(e) => setEdited(e.target.value)} />
        </Field>
        {edited !== null && <Button size="sm" variant="ghost" icon={RotateCw} onClick={() => setEdited(null)}>Dựng lại từ mẫu</Button>}
      </section>

      <section className="space-y-4 border-t pt-5">
        <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Cách chạy prompt">
          {([['external', 'AI bên ngoài'], ['local', 'AI trên máy']] as [Mode, string][]).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={cn('rounded px-3 py-1.5 text-sm text-muted', mode === id && 'bg-raised font-medium text-ink')}>
              {label}
            </button>
          ))}
        </div>
        {mode === 'external' ? (
          <Button variant="primary" icon={Copy} disabled={!prompt || missing.length > 0} onClick={() => void copy()}>
            Sao chép prompt
          </Button>
        ) : (
          local && <LocalControls value={local} onChange={setLocal} running={running} hasResult={Boolean(result)} disabled={!prompt || missing.length > 0} onRun={() => void generate()} onStop={() => abort.current?.abort()} />
        )}
        <Field label={mode === 'external' ? 'Dán kết quả từ AI' : 'Kết quả'} hint="Nhận văn bản thường, JSON hoặc JSON trong khối mã Markdown">
          <Textarea rows={8} value={result} readOnly={running} aria-live="polite" onChange={(e) => (setResult(e.target.value), setParsed(null))} />
        </Field>
        {props.onApply && (
          <Button icon={Wand2} disabled={!result.trim() || running} loading={parse.isPending} onClick={() => parse.mutate(result)}>
            Đọc kết quả
          </Button>
        )}
      </section>

      {parsed && content && props.onApply && (
        <ReviewFields
          key={result}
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
  )
}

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
          <input type="range" min={0} max={1.5} step={0.1} value={value.temperature} onChange={(e) => onChange({ ...value, temperature: Number(e.target.value) })} className="h-9 w-full accent-[rgb(var(--accent))]" />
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

function ReviewFields(props: { parsed: Parsed; content: Content; onApply: (fields: Partial<Content>) => Promise<void>; onDiscard: () => void }) {
  const { parsed, content } = props
  const current = content as unknown as Record<string, unknown>
  const names = Object.keys(parsed.fields)
  // Empty fields are preselected; anything that would overwrite existing text is opt-in.
  const [chosen, setChosen] = useState<string[]>(() => names.filter((name) => !show(current[name]).trim()))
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
    <section className="space-y-3 rounded-lg border border-accent/40 p-4" aria-label="Xem trước kết quả">
      <h3 className="font-semibold">Xem trước, chọn trường muốn ghi</h3>
      {parsed.warnings.map((warning) => <Notice key={warning} tone="warn">{warning}</Notice>)}
      <ul className="divide-y">
        {names.map((name) => {
          const before = show(current[name]).trim()
          return (
            <li key={name} className="py-3">
              <Checkbox
                label={FIELD_LABELS[name] ?? name}
                hint={before ? 'Sẽ ghi đè nội dung hiện có' : 'Đang trống'}
                checked={chosen.includes(name)}
                onChange={(on) => setChosen((list) => (on ? [...list, name] : list.filter((n) => n !== name)))}
              />
              <div className="ml-6 mt-2 space-y-2">
                {before && <p className="whitespace-pre-wrap border-l-2 pl-3 text-xs text-muted">{before}</p>}
                <p className="whitespace-pre-wrap border-l-2 border-accent pl-3 [overflow-wrap:anywhere]">{show(parsed.fields[name])}</p>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="flex gap-2">
        <Button variant="primary" icon={Check} disabled={!chosen.length} loading={busy} onClick={() => void apply()}>Ghi {chosen.length} trường</Button>
        <Button variant="ghost" onClick={props.onDiscard}>Bỏ qua</Button>
      </div>
    </section>
  )
}
