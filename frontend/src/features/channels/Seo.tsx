/** Search preparation for one library video: keywords, titles, description, tags and chapters. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Copy, Plus, Save, Search, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, Notice, Panel, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { TaskDialog } from '@/features/ai/TaskRunner'
import { Issues } from '@/features/channels/Issues'
import { useAction, useDebounced } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatClock, parseClock } from '@/lib/format'
import { copyText, splitList } from '@/lib/utils'
import { YOUTUBE_DEFAULTS, type Account, type Content, type Paged, type Video } from '@/types'
import type { Issue } from '@/types/centers'

interface Draft { title: string; description: string; tags: string; main: string; secondary: string; variants: string; chapters: { at: string; title: string }[]; thumbnail: string }
const lines = (text: string) => splitList(text, /\n+/)
const clock = (seconds: number) => formatClock(seconds).replace(/\.\d+$/, '')

export function Seo({ account }: { account?: Account }) {
  const [params, setParams] = useSearchParams()
  const videoId = Number(params.get('video')) || null
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items
  const video = videos?.find((v) => v.id === videoId)
  const content = useQuery({ queryKey: ['content', videoId], queryFn: () => api.post<Content>(`/videos/${videoId}/content`), enabled: videoId !== null }).data
  return (
    <>
      <Panel><Field label="Video trong thư viện" hint="Nội dung soạn ở đây dùng cho lần đăng tới. Với video đã có trên kênh, hãy chép sang YouTube Studio."><Select value={videoId ?? ''} onChange={(e) => setParams(e.target.value ? { video: e.target.value } : {}, { replace: true })} options={[['', 'Chọn video'], ...(videos ?? []).map((v): [number, string] => [v.id, v.name])]} /></Field></Panel>
      {!videoId ? <Panel><EmptyState icon={Search} title="Chọn video để soạn tiêu đề, mô tả và từ khóa" /></Panel> : !content ? <RowsSkeleton /> : <Editor key={content.id} account={account} content={content} video={video} />}
    </>
  )
}

/** Chapters are added below the description on saving, so take the old ones off before editing again. */
function withoutChapters(text: string, count: number): string {
  if (!count) return text
  const rows = text.trimEnd().split('\n')
  while (count-- > 0 && /^\d+:\d\d(:\d\d)? /.test(rows[rows.length - 1] ?? '')) rows.pop()
  return rows.join('\n').trimEnd()
}

function Editor({ account, content, video }: { account?: Account; content: Content; video?: Video }) {
  const confirm = useConfirm()
  const own = account ? content.page_overrides[account.id] : undefined
  const [form, setForm] = useState<Draft>(() => ({
    title: own?.title || content.title,
    description: withoutChapters(own?.caption || content.description || content.caption, content.seo.chapters.length),
    tags: (own?.youtube?.tags.length ? own.youtube.tags : content.keywords).join(', '),
    main: content.seo.main_keyword,
    secondary: content.seo.secondary_keywords.join(', '),
    variants: content.seo.title_variants.join('\n'),
    chapters: content.seo.chapters.map((c) => ({ at: clock(c.at), title: c.title })),
    thumbnail: content.seo.thumbnail_text,
  }))
  const [asking, setAsking] = useState(false)
  const [dirty, setDirty] = useState(false)
  const set = (change: Partial<Draft>) => (setForm((f) => ({ ...f, ...change })), setDirty(true))
  const badTime = form.chapters.some((c) => parseClock(c.at) === null)
  const chapters = form.chapters.map((c) => ({ at: parseClock(c.at) ?? 0, title: c.title }))
  const request = { title: form.title, description: form.description, tags: splitList(form.tags), main_keyword: form.main, secondary_keywords: splitList(form.secondary), chapters, duration: video?.duration ?? null }
  const settled = useDebounced(request, 400)
  const check = useQuery({ queryKey: ['seo-check', settled], queryFn: () => api.post<{ issues: Issue[]; chapters_text: string }>('/channels/seo/check', settled), enabled: !badTime, placeholderData: (p) => p })
  const checked = check.data
  /** The chapter lines being saved must come from what is on screen now. */
  const settling = check.isPlaceholderData || JSON.stringify(settled) !== JSON.stringify(request)
  const seo = { main_keyword: form.main, secondary_keywords: splitList(form.secondary), title_variants: lines(form.variants), chapters, thumbnail_text: form.thumbnail }
  const save = useAction(
    () => {
      const caption = [form.description.trim(), checked?.chapters_text].filter(Boolean).join('\n\n')
      const title = form.title.trim()
      if (!account) return api.patch<Content>(`/content/${content.id}`, { seo, title, description: caption, keywords: splitList(form.tags) })
      const before = own ?? { title: '', caption: '', hashtags: [] }
      const youtube = { ...(before.youtube ?? { ...YOUTUBE_DEFAULTS, ...account.preferences.youtube }), tags: splitList(form.tags) }
      return api.patch<Content>(`/content/${content.id}`, { seo, page_overrides: { ...content.page_overrides, [account.id]: { ...before, title, caption, youtube } } })
    },
    { success: account ? 'Đã lưu vào bài YouTube của video này.' : 'Đã lưu vào nội dung video.', refresh: ['content', 'videos'], onDone: () => setDirty(false) },
  )
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const broken = badTime || checked?.issues.some((i) => i.level === 'error')
  const submit = async () => {
    const approved = ['approved', 'scheduled'].includes(content.status)
    if (!approved || (await confirm({ title: 'Nội dung này đã duyệt', body: 'Lưu thay đổi sẽ bỏ lượt duyệt. Bạn cần duyệt lại trước khi đăng.', action: 'Lưu và duyệt lại sau' }))) save.mutate(undefined)
  }
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Panel title="Nội dung" actions={<Button size="sm" icon={Sparkles} onClick={() => setAsking(true)}>Nhờ AI gợi ý</Button>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Từ khóa chính"><Input maxLength={200} value={form.main} onChange={(e) => set({ main: e.target.value })} /></Field><Field label="Từ khóa phụ" hint="Cách nhau bằng dấu phẩy"><Input value={form.secondary} onChange={(e) => set({ secondary: e.target.value })} /></Field></div>
          <Field label="Tiêu đề" hint={`${form.title.length}/100 ký tự`}><Input maxLength={300} value={form.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label="Các tiêu đề để cân nhắc" hint="Mỗi dòng một tiêu đề"><Textarea rows={3} value={form.variants} onChange={(e) => set({ variants: e.target.value })} /></Field>
          {lines(form.variants).length > 0 && <div className="flex flex-wrap gap-2">{lines(form.variants).map((v) => <Button key={v} size="sm" variant="ghost" className="h-auto min-h-8 max-w-full whitespace-normal py-1.5 text-left" disabled={v === form.title} onClick={() => set({ title: v })}>Chọn: {v}</Button>)}</div>}
          <Field label="Mô tả" hint={`${form.description.length}/5000 ký tự`}><Textarea rows={7} value={form.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="Thẻ" hint="Cách nhau bằng dấu phẩy, tổng cộng tối đa 500 ký tự"><Input value={form.tags} onChange={(e) => set({ tags: e.target.value })} /></Field>
          <Field label="Chữ trên thumbnail"><Input maxLength={200} value={form.thumbnail} onChange={(e) => set({ thumbnail: e.target.value })} /></Field>
        </div>
      </Panel>
      <div className="space-y-5">
        <Panel title="Chương" note="Chỉ cần cho video dài" actions={<Button size="sm" variant="ghost" icon={Plus} onClick={() => set({ chapters: [...form.chapters, { at: form.chapters.length ? '' : '0:00', title: '' }] })}>Thêm chương</Button>}>
          {form.chapters.length ? (
            <ul className="space-y-2">{form.chapters.map((c, i) => (
              <li key={i} className="flex items-center gap-2">
                <Input aria-label={`Mốc chương ${i + 1}`} className="w-20 tabular-nums" aria-invalid={parseClock(c.at) === null || undefined} placeholder="1:30" value={c.at} onChange={(e) => set({ chapters: form.chapters.map((x, n) => (n === i ? { ...x, at: e.target.value } : x)) })} />
                <Input aria-label={`Tên chương ${i + 1}`} maxLength={200} value={c.title} onChange={(e) => set({ chapters: form.chapters.map((x, n) => (n === i ? { ...x, title: e.target.value } : x)) })} />
                <IconButton label={`Xóa chương ${i + 1}`} icon={Trash2} onClick={() => set({ chapters: form.chapters.filter((_, n) => n !== i) })} />
              </li>
            ))}</ul>
          ) : <p className="text-support text-muted">Chưa có chương nào.</p>}
        </Panel>
        <Panel title="Kiểm tra">
          <Issues issues={badTime ? [{ level: 'error', message: 'Có chương ghi sai mốc thời gian. Viết dạng 1:30.' }] : checked?.issues ?? []} ok="Không thấy vấn đề nào." />
          <p className="mt-4 border-t pt-3 text-xs text-muted">Kiểm tra theo giới hạn của YouTube và vài quy tắc viết rõ ràng. Không phải dự đoán thứ hạng tìm kiếm.</p>
        </Panel>
        <Panel>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={Save} loading={save.isPending} disabled={broken || !checked || settling} onClick={() => void submit()}>{account ? 'Lưu cho bài YouTube' : 'Lưu'}</Button>
            <Button variant="ghost" icon={Copy} onClick={() => void copyText([form.title, form.description, checked?.chapters_text].filter(Boolean).join('\n\n'), 'Đã sao chép tiêu đề, mô tả và chương.')}>Sao chép tất cả</Button>
          </div>
          {!account && <div className="mt-3"><Notice>Kết nối kênh YouTube để đưa nội dung này thẳng vào bài đăng.</Notice></div>}
        </Panel>
      </div>
      {asking && (
        <TaskDialog
          title="Nhờ AI viết nội dung YouTube"
          only={video && video.duration > 180 ? ['long_form', 'youtube'] : ['youtube', 'long_form']}
          context={{ video_id: content.video_id, account_id: account?.id }}
          canUse={() => true}
          useLabel="Đưa vào biểu mẫu"
          onClose={() => setAsking(false)}
          onUse={({ values }) => {
            const v = values as { title_variants?: string[]; description?: string; hashtags?: string[]; tags?: string[]; chapters?: { at: number; title: string }[]; thumbnail_text?: string; cta?: string; disclosure?: string }
            set({
              ...(v.title_variants && { variants: v.title_variants.join('\n'), ...(!form.title && { title: v.title_variants[0] }) }),
              ...(v.description && { description: [v.description, v.cta, v.disclosure, v.hashtags?.join(' ')].filter(Boolean).join('\n\n') }),
              ...(v.tags && { tags: v.tags.join(', ') }),
              ...(v.chapters && { chapters: v.chapters.map((c) => ({ at: clock(c.at), title: c.title })) }),
              ...(v.thumbnail_text && { thumbnail: v.thumbnail_text }),
            })
            return Promise.resolve()
          }}
        />
      )}
    </div>
  )
}
