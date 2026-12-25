/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { EmptyState, PageHeader, Panel, StatusBadge } from '@/components/ui/display'
import { Field, Select } from '@/components/ui/form'
import { AiWorkbench } from '@/features/ai/AiWorkbench'
import { ContextManager } from '@/features/ai/ContextManager'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Content, Paged, Video } from '@/types'
import { Bot } from 'lucide-react'

interface Run {
  id: number
  mode: string
  model: string
  result: string
  prompt: string
  status: string
  created_at: string
}

export default function AssistantPage() {
  const [params] = useSearchParams()
  const [videoId, setVideoId] = useState<number | null>(Number(params.get('video')) || null)
  const client = useQueryClient()
  const { at } = useZone()
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items
  const content = useQuery({
    queryKey: ['content', videoId],
    queryFn: () => api.post<Content>(`/videos/${videoId}/content`),
    enabled: videoId !== null,
  }).data
  const runs = useQuery({ queryKey: ['runs', videoId], queryFn: () => api.get<Run[]>('/ai/runs', { video_id: videoId }) }).data
  const save = useAction((fields: Partial<Content>) => api.patch<Content>(`/content/${content?.id}`, fields), {
    success: 'Đã ghi vào nội dung video.',
    refresh: ['content', 'videos'],
  })
  return (
    <>
      <PageHeader
        title="AI Assistant"
        note="Dựng prompt từ dữ liệu của bạn, chạy bằng AI bên ngoài hoặc Ollama trên máy. Không cần API trả phí."
        actions={videoId && <Button asChild><Link to={`/studio/${videoId}`}>Tự nhập trong Studio</Link></Button>}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Panel>
          <Field label="Video" className="mb-4" hint={videoId ? undefined : 'Chọn video để ghi kết quả vào nội dung. Bỏ trống nếu chỉ cần tạo văn bản.'}>
            <Select value={videoId ?? ''} onChange={(e) => setVideoId(Number(e.target.value) || null)} options={[['', 'Không gắn với video'], ...(videos ?? []).map((v) => [v.id, v.name] as [number, string])]} />
          </Field>
          <AiWorkbench
            key={videoId}
            videoId={videoId}
            content={videoId ? (content ?? null) : null}
            onApply={videoId ? async (fields) => {
              await save.mutateAsync(fields)
              await client.invalidateQueries({ queryKey: ['runs'] })
            } : undefined}
          />
        </Panel>
        <div className="space-y-5">
          <Panel title="Ngữ cảnh"><ContextManager videoId={videoId ?? undefined} /></Panel>
          <Panel title="Lần chạy gần đây" flush>
            {runs?.length ? (
              <ul className="divide-y">
                {runs.map((run) => (
                  <li key={run.id} className="px-4 py-3">
                    <div className="flex justify-between gap-3 text-xs text-muted">
                      <span>{run.mode === 'local' ? run.model : 'AI bên ngoài'}, {at(run.created_at)}</span>
                      {run.mode === 'local' && <StatusBadge status={run.status} />}
                    </div>
                    <details className="mt-1">
                      <summary className="cursor-pointer truncate">{(run.result || run.prompt).slice(0, 90)}</summary>
                      <p className="mt-2 whitespace-pre-wrap text-xs text-muted [overflow-wrap:anywhere]">{run.result || run.prompt}</p>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Bot} title="Chưa có lần chạy nào" />
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
