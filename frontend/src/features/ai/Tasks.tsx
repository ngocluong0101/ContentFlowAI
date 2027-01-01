/** Every AI task on one screen. Results go to the chosen video, the idea bank or the context library. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useNavigate } from 'react-router-dom'
import { plain, TaskRunner, type TaskResult } from '@/features/ai/TaskRunner'
import { useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Content, Seo } from '@/types'
import type { IdeaFields } from '@/types/centers'

/** Answer fields that have a place in the content form. Outline, script and the rest are kept as a context instead. */
function toContent(values: Record<string, unknown>, content: Content): Partial<Content> {
  const v = values as { title?: string; caption?: string; description?: string; hook?: string; cta?: string; hashtags?: string[]; tags?: string[]; disclosure?: string } & Partial<Seo>
  const seo = { ...content.seo, ...(v.title_variants && { title_variants: v.title_variants }), ...(v.chapters && { chapters: v.chapters }), ...(v.thumbnail_text && { thumbnail_text: v.thumbnail_text }) }
  return {
    ...(v.title && { title: v.title }),
    ...(v.caption && { caption: v.caption }),
    ...(v.description && { description: v.description }),
    ...(v.hook && { hook: v.hook }),
    ...(v.cta && { cta: v.cta }),
    ...(v.hashtags && { hashtags: v.hashtags }),
    ...(v.tags && { keywords: v.tags }),
    ...(v.disclosure && { disclosure_text: v.disclosure }),
    ...((v.title_variants || v.chapters || v.thumbnail_text) && { seo }),
  }
}

export function Tasks({ videoId, content, onApply }: { videoId: number | null; content: Content | null; onApply: (fields: Partial<Content>) => Promise<void> }) {
  const navigate = useNavigate()
  const ideas = useAction((items: IdeaFields[]) => api.post<unknown[]>('/ideas', { items }), { success: (r) => `Đã thêm ${r.length} ý tưởng.`, refresh: ['ideas'], onDone: () => void navigate('/ideas') })
  const keep = useAction((body: { name: string; content: string; video_id: number | null; scope: string; kind: string }) => api.post('/contexts', body), { success: 'Đã lưu vào thư viện ngữ cảnh.', refresh: ['contexts'] })
  const use = async ({ task, values, ideas: items, videoId: target, source }: TaskResult) => {
    if (task.result === 'ideas') return ideas.mutateAsync(items)
    const fields = content && target === content.video_id ? toContent(values, content) : {}
    if (Object.keys(fields).length) await onApply(fields)
    const rest = Object.entries(values).filter(([id]) => !content || target !== content.video_id || ['text', 'script', 'outline'].includes(id))
    if (rest.length)
      await keep.mutateAsync({ name: task.label, content: rest.map(([id, value]) => (task.fields[id] ? `${task.fields[id]}:\n${plain(value)}` : plain(value))).join('\n\n'), video_id: target, scope: target ? 'video' : 'library', kind: ['chatgpt', 'claude', 'gemini'].includes(source) ? source : 'manual' })
  }
  return <TaskRunner context={{ video_id: videoId }} canUse={() => true} onUse={use} useLabel={content ? 'Ghi vào nội dung video' : 'Lưu vào ngữ cảnh'} />
}
