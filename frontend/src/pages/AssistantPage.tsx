/** Local chat, or a guided hand-off to an AI outside the app. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Clapperboard, Cpu, Globe, ListChecks } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageHeader, Panel } from '@/components/ui/display'
import { Segmented, Select } from '@/components/ui/form'
import { AiWorkbench } from '@/features/ai/AiWorkbench'
import { Chat } from '@/features/ai/Chat'
import { Tasks } from '@/features/ai/Tasks'
import { ContextManager } from '@/features/ai/ContextManager'
import { useAction, useStored } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Content, Paged, Video } from '@/types'

export default function AssistantPage() {
  const [params, setParams] = useSearchParams()
  const [mode, setMode] = useStored<'tasks' | 'local' | 'external'>('assistant-mode', 'local')
  const [videoId, setVideoId] = useState<number | null>(Number(params.get('video')) || null)
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items
  const content = useQuery({ queryKey: ['content', videoId], queryFn: () => api.post<Content>(`/videos/${videoId}/content`), enabled: videoId !== null }).data ?? null
  const save = useAction((fields: Partial<Content>) => api.patch<Content>(`/content/${content?.id}`, fields), { refresh: ['content', 'videos', 'runs'] })
  const apply = async (fields: Partial<Content>) => {
    const before = Object.fromEntries(Object.keys(fields).map((key) => [key, content?.[key as keyof Content]])) as Partial<Content>
    await save.mutateAsync(fields)
    toast.success('Đã ghi vào nội dung video.', { duration: 12_000, action: { label: 'Hoàn tác', onClick: () => save.mutate(before) } })
  }
  const choose = (id: number | null) => {
    setVideoId(id)
    setParams((p) => (id ? p.set('video', String(id)) : p.delete('video'), p), { replace: true })
  }
  return (
    <>
      <PageHeader
        title="AI Assistant"
        actions={
          <>
            {videoId && <Button asChild variant="ghost"><Link to={`/studio/${videoId}?panel=prompt`}><Clapperboard size={15} /> Mở trong Studio</Link></Button>}
            <Select aria-label="Video làm việc" className="w-60" value={videoId ?? ''} onChange={(e) => choose(Number(e.target.value) || null)} options={[['', 'Không gắn với video'], ...(videos ?? []).map((v) => [v.id, v.name] as [number, string])]} />
            <Segmented label="Nguồn AI" value={mode} onChange={setMode} options={[{ value: 'local', label: 'AI trên máy', icon: Cpu }, { value: 'external', label: 'AI bên ngoài', icon: Globe }, { value: 'tasks', label: 'Tác vụ', icon: ListChecks }]} />
          </>
        }
      />
      {mode === 'tasks' ? <Panel><Tasks key={videoId} videoId={videoId} content={content} onApply={apply} /></Panel> : mode === 'local' ? (
        <div className="space-y-4">
          <Chat video={videos?.find((v) => v.id === videoId)} content={content} onApply={apply} />
          <Panel title="Ngữ cảnh"><ContextManager videoId={videoId ?? undefined} /></Panel>
        </div>
      ) : (
        <div className="space-y-4">
          <Panel><AiWorkbench key={videoId} externalOnly videoId={videoId} content={content} onApply={videoId ? apply : undefined} /></Panel>
          <Panel title="Ngữ cảnh"><ContextManager videoId={videoId ?? undefined} /></Panel>
        </div>
      )}
    </>
  )
}
