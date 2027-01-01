/** Many clips from one video: list, suggestions, AI proposals and batch rendering. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Clapperboard, ClipboardPaste, Copy, ExternalLink, MoreHorizontal, PencilLine, Play, Plus, ScanSearch, Scissors, Square, Trash2, WandSparkles } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Notice, Progress, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { Checkbox, Field, Input, Segmented, Select, Textarea } from '@/components/ui/form'
import { ActionMenu, useConfirm } from '@/components/ui/overlay'
import { ClipForm } from '@/features/studio/ClipForm'
import { clipLength, type ClipEditor } from '@/features/studio/clipEditor'
import { Group } from '@/features/studio/ProcessPanel'
import { showError, useAction, useSettings } from '@/hooks/data'
import { api, streamGenerate, withQuery } from '@/lib/api'
import { formatClock, formatDuration } from '@/lib/format'
import { CLIP_KINDS } from '@/lib/labels'
import { copyText } from '@/lib/utils'
import type { Clip, ClipProposal, ClipSuggestions, ModelList, Range, Task, VideoDetail } from '@/types'

const ACTIVE = ['queued', 'running']
type View = 'clips' | 'suggest' | 'ai'
interface Props {
  video: VideoDetail
  player: RefObject<HTMLVideoElement>
  editor: ClipEditor
  tasks: Task[] | undefined
  subtitlesDirty: boolean
  onSubtitles: () => void
}

export function ClipPanel(props: Props) {
  const { video, editor } = props
  const [view, setView] = useState<View>('clips')
  const clips = useQuery({
    queryKey: ['clips', video.id],
    queryFn: () => api.get<Clip[]>(`/videos/${video.id}/clips`),
    refetchInterval: (query) => (query.state.data?.some((c) => ACTIVE.includes(c.status)) ? 1500 : false),
  })
  const add = useAction((items: Pick<ClipProposal, 'name' | 'ranges'>[]) => api.post<Clip[]>(`/videos/${video.id}/clips`, { clips: items }), {
    success: (made) => `Đã thêm ${made.length} clip.`,
    refresh: ['clips'],
  })
  const play = (ranges: Range[]) => {
    if (!props.player.current) return
    props.player.current.currentTime = ranges[0].start
    void props.player.current.play().catch(() => undefined)
  }
  if (editor.clip) return <ClipForm key={editor.clip.id} {...props} />
  const addAll = async (items: ClipProposal[]) => {
    const made = await add.mutateAsync(items).catch(() => null)
    if (made) setView('clips')
    return Boolean(made)
  }
  return (
    <div className="space-y-5 p-5">
      <Segmented className="flex" label="Cách tạo clip" value={view} onChange={setView} options={[{ value: 'clips', label: `Clip (${clips.data?.length ?? 0})` }, { value: 'suggest', label: 'Gợi ý đoạn' }, { value: 'ai', label: 'Hỏi AI' }]} />
      <div className={view === 'clips' ? '' : 'hidden'}>
        {clips.error ? <ErrorState error={clips.error} onRetry={() => void clips.refetch()} /> : !clips.data ? <RowsSkeleton rows={3} /> : (
          <ClipList {...props} clips={clips.data} adding={add.isPending} onPlay={play} onAdd={(item) => add.mutate([item], { onSuccess: ([clip]) => editor.open(clip) })} />
        )}
      </div>
      <div className={view === 'suggest' ? '' : 'hidden'}><Suggest {...props} adding={add.isPending} onAdd={addAll} onPlay={play} /></div>
      <div className={view === 'ai' ? '' : 'hidden'}><AskAi {...props} adding={add.isPending} onAdd={addAll} onPlay={play} /></div>
    </div>
  )
}

function ClipList({ video, player, editor, clips, adding, onAdd, onPlay }: Props & { clips: Clip[]; adding: boolean; onAdd: (item: Pick<ClipProposal, 'name' | 'ranges'>) => void; onPlay: (ranges: Range[]) => void }) {
  const confirm = useConfirm()
  const [picked, setPicked] = useState<number[]>([])
  const free = clips.filter((c) => !ACTIVE.includes(c.status))
  const chosen = free.filter((c) => picked.includes(c.id)).map((c) => c.id)
  const refresh = ['clips', 'tasks']
  const render = useAction((ids: number[]) => api.post<Clip[]>('/clips/render', { ids }), { success: (list) => `Đã xếp ${list.length} clip vào hàng dựng.`, refresh, onDone: () => setPicked([]) })
  const cancel = useAction((task: number) => api.post(`/tasks/${task}/cancel`), { success: 'Đã hủy dựng. Clip vẫn được giữ.', refresh })
  const split = useAction((clip: Clip) => api.post(`/clips/${clip.id}/split`, { at: player.current?.currentTime ?? 0 }), { success: 'Đã tách thành hai clip.', refresh })
  const remove = useAction((id: number) => api.delete(`/clips/${id}`), { success: 'Đã xóa clip.', refresh })
  const askRemove = async (clip: Clip) => {
    const body = clip.output_video_id ? 'Cách cắt của clip sẽ mất. Video đã dựng vẫn nằm trong thư viện.' : 'Cách cắt của clip sẽ mất. Video nguồn không bị ảnh hưởng.'
    if (await confirm({ title: `Xóa “${clip.name}”?`, body, action: 'Xóa', danger: true })) remove.mutate(clip.id)
  }
  const blank = () => {
    const start = Math.min(player.current?.currentTime ?? 0, Math.max(0, video.duration - 1))
    onAdd({ name: `Clip ${clips.length + 1}`, ranges: [{ start, end: Math.min(video.duration, start + 30) }] })
  }
  const create = <Button icon={Plus} loading={adding} onClick={blank}>Thêm clip tại vị trí phát</Button>
  if (!clips.length)
    return <EmptyState icon={Scissors} title="Chưa có clip nào" action={create}>Mỗi clip là một cách cắt từ video này. Khi dựng, clip thành video riêng trong thư viện, có nội dung, lượt duyệt và lịch đăng riêng.</EmptyState>
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Checkbox label={chosen.length ? `Đã chọn ${chosen.length}` : 'Chọn tất cả'} checked={chosen.length ? (chosen.length === free.length ? true : 'indeterminate') : false} disabled={!free.length} onChange={() => setPicked(chosen.length === free.length ? [] : free.map((c) => c.id))} />
        <span className="flex-1" />
        {create}
        <Button variant="primary" icon={Clapperboard} disabled={!chosen.length} loading={render.isPending} onClick={() => render.mutate(chosen)}>{chosen.length > 1 ? `Dựng ${chosen.length} clip` : 'Dựng clip'}</Button>
      </div>
      <ul className="space-y-2" aria-label="Danh sách clip">
        {clips.map((clip) => {
          const active = ACTIVE.includes(clip.status)
          return (
            <li key={clip.id} className="rounded-lg border p-3 transition-colors hover:border-line-strong">
              <div className="flex items-start gap-2.5">
                <Checkbox hideLabel label={`Chọn ${clip.name}`} disabled={active} checked={picked.includes(clip.id) && !active} onChange={(on) => setPicked(on ? [...picked, clip.id] : picked.filter((id) => id !== clip.id))} />
                <button type="button" disabled={active} className="min-w-0 flex-1 rounded text-left" onClick={() => editor.open(clip)}>
                  <span className="block font-medium [overflow-wrap:anywhere]">{clip.name}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed tabular-nums text-muted">
                    {clip.ranges.map((r) => `${formatClock(r.start)} – ${formatClock(r.end)}`).join(', ')}, dài {formatDuration(clipLength(clip.ranges, clip.recipe.speed))}
                  </span>
                </button>
                <IconButton label="Xem đoạn này" icon={Play} onClick={() => onPlay(clip.ranges)} />
                <ActionMenu
                  trigger={<IconButton label={`Thao tác với ${clip.name}`} icon={MoreHorizontal} />}
                  items={[
                    { label: 'Sửa clip', icon: PencilLine, disabled: active, onSelect: () => editor.open(clip) },
                    { label: 'Tách tại vị trí phát', icon: Scissors, disabled: active, onSelect: () => split.mutate(clip) },
                    { label: 'Xóa clip', icon: Trash2, danger: true, disabled: active, onSelect: () => void askRemove(clip) },
                  ]}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 pl-[26px]">
                <StatusBadge status={clip.status} />
                {clip.kind && <Badge>{CLIP_KINDS[clip.kind] ?? clip.kind}</Badge>}
                {active && <span className="min-w-24 flex-1"><Progress value={clip.progress} label={`Tiến độ dựng ${clip.name}`} /></span>}
                {active && clip.task_id && <Button size="sm" variant="ghost" icon={Square} onClick={() => cancel.mutate(clip.task_id!)}>Hủy</Button>}
                {clip.output_video_id && !active && <Button size="sm" variant="ghost" icon={ExternalLink} asChild><Link to={`/studio/${clip.output_video_id}`}>Mở video đã dựng</Link></Button>}
              </div>
              {clip.status === 'failed' && <p className="mt-2 pl-[26px] text-xs leading-relaxed text-bad [overflow-wrap:anywhere]">{clip.error}</p>}
              {clip.reason && <p className="mt-2 pl-[26px] text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">{clip.reason}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Shared by measured suggestions and AI answers: nothing becomes a clip until it is picked. */
function Proposals({ items, adding, onAdd, onPlay }: { items: (ClipProposal & { text?: string })[]; adding: boolean; onAdd: (items: ClipProposal[]) => Promise<boolean>; onPlay: (ranges: Range[]) => void }) {
  const [off, setOff] = useState<number[]>([])
  useEffect(() => setOff([]), [items])
  const chosen = items.filter((_, i) => !off.includes(i))
  return (
    <div className="space-y-3">
      <ul className="space-y-2" aria-label="Đoạn được đề xuất">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2.5 rounded-lg border p-3">
            <Checkbox className="min-w-0 flex-1" label={item.name} checked={!off.includes(i)} onChange={(on) => setOff(on ? off.filter((x) => x !== i) : [...off, i])}
              hint={<>
                <span className="block tabular-nums">{item.ranges.map((r) => `${formatClock(r.start)} – ${formatClock(r.end)}`).join(', ')}, dài {formatDuration(clipLength(item.ranges, 1))}</span>
                {item.reason && <span className="mt-1 block">Lý do: {item.reason}</span>}
                {item.text && <span className="mt-1 line-clamp-2">{item.text}</span>}
              </>}
            />
            <IconButton label="Xem đoạn này" icon={Play} onClick={() => onPlay(item.ranges)} />
          </li>
        ))}
      </ul>
      <Button variant="primary" icon={Plus} disabled={!chosen.length} loading={adding} onClick={() => void onAdd(chosen.map(({ name, kind, ranges, draft, reason, source }) => ({ name, kind, ranges, draft, reason, source })))}>{`Thêm ${chosen.length} clip`}</Button>
    </div>
  )
}

const LENGTHS: [string, string][] = [15, 30, 45, 60, 90, 180].map((s) => [String(s), `Khoảng ${s} giây`])

function Suggest({ video, tasks, adding, onAdd, onPlay }: Props & { adding: boolean; onAdd: (items: ClipProposal[]) => Promise<boolean>; onPlay: (ranges: Range[]) => void }) {
  const [target, setTarget] = useState('30')
  const query = useQuery({
    queryKey: ['clip-suggestions', video.id, target],
    queryFn: () => api.get<ClipSuggestions>(`/videos/${video.id}/clip-suggestions`, { target }),
    placeholderData: (previous) => previous,
  })
  const task = tasks?.find((t) => t.kind === 'analyse')
  const busy = task && ACTIVE.includes(task.status)
  const analyse = useAction(() => api.post(`/videos/${video.id}/analyse`), { success: 'Đang tìm khoảng lặng và chỗ chuyển cảnh.', refresh: ['tasks'] })
  const data = query.data
  const [items, setItems] = useState<(ClipProposal & { text?: string })[]>([])
  useEffect(() => {
    setItems(data?.items.map((s, i) => ({ name: s.text.split(/\s+/).slice(0, 8).join(' ').slice(0, 80) || `Đoạn ${i + 1}`, ranges: [{ start: s.start, end: s.end }], reason: s.reasons.join(', '), source: 'detected' as const, text: s.text })) ?? [])
  }, [data])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Độ dài mong muốn" className="w-48"><Select value={target} onChange={(e) => setTarget(e.target.value)} options={LENGTHS} /></Field>
        <Button icon={ScanSearch} loading={analyse.isPending || Boolean(busy)} onClick={() => analyse.mutate(undefined)}>{data?.analysed ? 'Phân tích lại' : 'Phân tích video'}</Button>
      </div>
      {busy && <Progress value={task.progress} label="Tiến độ phân tích" />}
      {task?.status === 'failed' && <Notice tone="bad" title="Chưa phân tích được">{task.error}</Notice>}
      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : items.length ? (
        <>
          <p className="text-support text-muted">Gợi ý dựa trên {[data?.has_transcript && 'lời thoại', data?.analysed && 'khoảng lặng và chỗ chuyển cảnh đo được'].filter(Boolean).join(', ')}. Đây không phải dự đoán lượt xem.</p>
          <Proposals items={items} adding={adding} onAdd={onAdd} onPlay={onPlay} />
        </>
      ) : data && !busy && (
        <EmptyState icon={ScanSearch} title={data.analysed ? 'Không tìm được chỗ cắt rõ ràng' : 'Chưa có gì để gợi ý'}>
          {data.analysed ? 'Thử độ dài khác, hoặc thêm phụ đề để ứng dụng biết câu nói bắt đầu và kết thúc ở đâu.' : 'Phân tích video để tìm khoảng lặng và chỗ chuyển cảnh. Có phụ đề thì gợi ý sẽ cắt đúng câu.'}
        </EmptyState>
      )}
    </div>
  )
}

interface Answer {
  clips: ClipProposal[]
  rejected: { position: number; reason: string }[]
}

function AskAi({ video, subtitlesDirty, onSubtitles, adding, onAdd, onPlay }: Props & { adding: boolean; onAdd: (items: ClipProposal[]) => Promise<boolean>; onPlay: (ranges: Range[]) => void }) {
  const client = useQueryClient()
  const settings = useSettings().data?.values
  const models = useQuery({ queryKey: ['models'], queryFn: () => api.get<ModelList>('/ai/models') }).data
  const [ask, setAsk] = useState({ count: '5', seconds: '30', wish: '' })
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [running, setRunning] = useState(false)
  const abort = useRef<AbortController>(undefined)
  useEffect(() => () => abort.current?.abort(), [])
  const read = useAction((value: string) => api.post<Answer>(`/videos/${video.id}/clip-answer`, { text: value }), { onDone: setAnswer })
  const prompt = async () => (await client.fetchQuery({ queryKey: ['clip-prompt', video.id, ask, video.segments], queryFn: () => api.get<{ prompt: string }>(withQuery(`/videos/${video.id}/clip-prompt`, ask)) })).prompt
  const copy = async () => {
    try {
      await copyText(await prompt(), 'Đã sao chép prompt.', 'Dán vào ChatGPT, Claude hoặc Gemini, rồi mang câu trả lời về đây.')
    } catch (error) {
      showError(error)
    }
  }
  const model = settings?.ollama_model || models?.models[0]?.name
  const generate = async () => {
    if (!settings || !model) return
    const control = (abort.current = new AbortController())
    setRunning(true)
    setText('')
    setAnswer(null)
    let all = ''
    try {
      const body = { prompt: await prompt(), model, system: settings.ai_system_prompt, temperature: settings.ai_temperature, json_output: true, video_id: video.id, template_id: null }
      await streamGenerate(body, (piece) => setText((all += piece)), control.signal)
      read.mutate(all)
    } catch (error) {
      if (!control.signal.aborted) showError(error)
    } finally {
      setRunning(false)
    }
  }
  if (!video.segments.length)
    return <EmptyState icon={WandSparkles} title="AI cần lời thoại để chọn đoạn" action={<Button onClick={onSubtitles}>Mở thẻ Phụ đề</Button>}>Nhận dạng giọng nói, nhập tệp SRT hoặc gõ phụ đề trước. AI chỉ chọn theo số dòng, nên thời gian cắt luôn lấy từ phụ đề thật.</EmptyState>
  return (
    <div className="space-y-5">
      {subtitlesDirty && <Notice tone="warn">Phụ đề có thay đổi chưa lưu. Prompt dùng bản đã lưu.</Notice>}
      <Group title="1. Yêu cầu">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Số clip"><Input type="number" min={1} max={20} value={ask.count} onChange={(e) => setAsk({ ...ask, count: e.target.value })} /></Field>
          <Field label="Mỗi clip khoảng (giây)"><Input type="number" min={5} max={600} value={ask.seconds} onChange={(e) => setAsk({ ...ask, seconds: e.target.value })} /></Field>
          <Field label="Mong muốn riêng (tùy chọn)" className="col-span-2"><Textarea rows={2} maxLength={1000} placeholder="Ví dụ: ưu tiên đoạn thử sản phẩm" value={ask.wish} onChange={(e) => setAsk({ ...ask, wish: e.target.value })} /></Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button icon={Copy} onClick={() => void copy()}>Sao chép prompt</Button>
          {running ? <Button icon={Square} onClick={() => abort.current?.abort()}>Dừng</Button> : <Button icon={WandSparkles} disabled={!models?.available || !model} onClick={() => void generate()}>{model && models?.available ? `Hỏi ${model}` : 'Ollama chưa sẵn sàng'}</Button>}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">Prompt chỉ gồm yêu cầu và lời thoại của video này.</p>
      </Group>
      <Group title="2. Câu trả lời của AI">
        <Textarea aria-label="Câu trả lời của AI" rows={6} className="font-mono text-xs" placeholder="Dán câu trả lời vào đây" value={text} onChange={(e) => (setText(e.target.value), setAnswer(null))} />
        <Button className="mt-3" icon={ClipboardPaste} disabled={!text.trim() || running} loading={read.isPending} onClick={() => read.mutate(text)}>Đọc câu trả lời</Button>
      </Group>
      {answer && (
        <Group title="3. Chọn clip muốn thêm">
          {answer.rejected.length > 0 && <div className="mb-3"><Notice tone="warn" title={`Bỏ qua ${answer.rejected.length} mục không dùng được`}>{answer.rejected.map((r) => `Mục ${r.position}: ${r.reason}.`).join(' ')}</Notice></div>}
          {answer.clips.length > 0 && <Proposals items={answer.clips} adding={adding} onPlay={onPlay} onAdd={async (items) => {
            const done = await onAdd(items)
            if (done) {
              setAnswer(null)
              setText('')
            }
            return done
          }} />}
        </Group>
      )}
    </div>
  )
}
