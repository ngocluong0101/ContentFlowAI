/** Create or edit one idea, write its script with AI, and hand it over to a video. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Clapperboard, Film, Sparkles, Trash2, Unlink } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Drawer, useConfirm } from '@/components/ui/overlay'
import { plain, TaskDialog } from '@/features/ai/TaskRunner'
import { PickMany } from '@/features/research/PickMany'
import { BLANK_IDEA, PLACES, PRIORITIES, useIdeas, useNiches, useProducts } from '@/features/research/shared'
import { useAccounts, useAction, useSettings } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Paged, Video } from '@/types'
import type { Idea, IdeaFields } from '@/types/centers'

const REFRESH = ['ideas', 'campaign']

export function IdeaDialog({ idea, onClose }: { idea: Idea | IdeaFields; onClose: () => void }) {
  const saved = 'id' in idea ? idea : null
  const confirm = useConfirm()
  const [form, setForm] = useState<IdeaFields>(() => Object.fromEntries(Object.keys(BLANK_IDEA).map((k) => [k, idea[k as keyof IdeaFields]])) as unknown as IdeaFields)
  const [asking, setAsking] = useState(false)
  const [video, setVideo] = useState<number | null>(null)
  const [copy, setCopy] = useState(true)
  const set = (change: Partial<IdeaFields>) => setForm((f) => ({ ...f, ...change }))
  const niches = useNiches().data ?? []
  const products = useProducts()
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected' || a.id === form.account_id) ?? []
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const meta = useIdeas({}).data
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
  const places = accounts.filter((a) => !form.platform || a.platform === form.platform.split('_')[0])

  // The stage shown for a linked video comes from the video, so it is not sent back as the user's choice.
  const payload = () => {
    const { stage, ...rest } = form
    return saved?.stage_derived ? rest : { ...rest, stage }
  }
  const save = useAction(() => (saved ? api.patch(`/ideas/${saved.id}`, payload()) : api.post('/ideas', { items: [form] })), { success: 'Đã lưu ý tưởng.', refresh: REFRESH, onDone: onClose })
  const link = useAction((id: number | null) => api.post<Idea>(`/ideas/${saved!.id}/video`, { video_id: id, copy_text: id !== null && copy }), { success: (i) => (i.video_id ? 'Đã gắn video.' : 'Đã bỏ gắn video.'), refresh: [...REFRESH, 'content', 'videos'], onDone: onClose })
  const archive = useAction((archived: boolean) => api.patch(`/ideas/${saved!.id}`, { archived }), { success: 'Đã cập nhật.', refresh: REFRESH, onDone: onClose })
  const remove = useAction(() => api.delete(`/ideas/${saved!.id}`), { success: 'Đã xóa ý tưởng.', refresh: REFRESH, onDone: onClose })
  const date = (key: 'planned_on' | 'deadline') => ({ value: form[key] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.value || null }) })
  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={saved ? 'Ý tưởng' : 'Thêm ý tưởng'}
        footer={
          <>
            <Button variant="primary" loading={save.isPending} disabled={!form.title.trim()} onClick={() => save.mutate(undefined)}>Lưu ý tưởng</Button>
            {saved && <Button variant="ghost" icon={saved.archived ? ArchiveRestore : Archive} onClick={() => archive.mutate(!saved.archived)}>{saved.archived ? 'Khôi phục' : 'Lưu trữ'}</Button>}
            {saved && <Button variant="ghost" className="ml-auto text-bad hover:bg-bad/10 hover:text-bad" icon={Trash2} onClick={() => void confirm({ title: 'Xóa ý tưởng này?', body: `${saved.title}. Video đã gắn không bị ảnh hưởng.`, action: 'Xóa', danger: true }).then((ok) => ok && remove.mutate(undefined))}>Xóa</Button>}
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ý tưởng" className="sm:col-span-2"><Input maxLength={300} value={form.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label="Nơi đăng"><Select value={form.platform} onChange={(e) => set({ platform: e.target.value as IdeaFields['platform'], account_id: null })} options={PLACES} /></Field>
          <Field label="Page hoặc kênh"><Select value={form.account_id ?? ''} onChange={(e) => set({ account_id: Number(e.target.value) || null })} options={[['', 'Chưa chọn'], ...places.map((a): [number, string] => [a.id, a.name])]} /></Field>
          <Field label="Giai đoạn" hint={saved?.stage_derived ? 'Theo trạng thái thật của video đã gắn' : undefined}>
            <Select disabled={saved?.stage_derived} value={form.stage} onChange={(e) => set({ stage: e.target.value })} options={Object.entries(meta?.stages ?? {}).filter(([id]) => saved?.stage_derived || meta?.manual_stages.includes(id))} />
          </Field>
          <Field label="Ưu tiên"><Select value={form.priority} onChange={(e) => set({ priority: e.target.value as IdeaFields['priority'] })} options={(['high', 'normal', 'low'] as const).map((p): [string, string] => [p, PRIORITIES[p][0]])} /></Field>
          <Field label="Ngày dự kiến" hint="Chỉ là kế hoạch, chưa hẹn giờ đăng"><Input type="date" {...date('planned_on')} /></Field>
          <Field label="Hạn chót"><Input type="date" {...date('deadline')} /></Field>
          <Field label="Chủ đề"><Input maxLength={500} value={form.topic} onChange={(e) => set({ topic: e.target.value })} /></Field>
          <Field label="Định dạng"><Input maxLength={300} value={form.format} onChange={(e) => set({ format: e.target.value })} /></Field>
          <Field label="Hook" className="sm:col-span-2"><Textarea rows={2} maxLength={2000} value={form.hook} onChange={(e) => set({ hook: e.target.value })} /></Field>
          <div className="sm:col-span-2">
            <Field label="Kịch bản"><Textarea rows={6} value={form.script} onChange={(e) => set({ script: e.target.value })} /></Field>
            <Button size="sm" variant="ghost" className="mt-1.5" icon={Sparkles} onClick={() => setAsking(true)}>Viết với AI</Button>
          </div>
          <Field label="Loạt bài"><Input list="idea-series" maxLength={200} value={form.series} onChange={(e) => set({ series: e.target.value })} /></Field>
          <datalist id="idea-series">{meta?.series.map((s) => <option key={s} value={s} />)}</datalist>
          <Field label="Tập"><Input type="number" min={1} max={1000} value={form.episode ?? ''} onChange={(e) => set({ episode: Number(e.target.value) || null })} /></Field>
          <Field label="Ngách"><Select value={form.niche_id ?? ''} onChange={(e) => set({ niche_id: Number(e.target.value) || null })} options={[['', 'Chưa chọn'], ...niches.map((n): [number, string] => [n.id, n.name])]} /></Field>
          <Field label="Chiến dịch"><Select value={form.campaign_id} onChange={(e) => set({ campaign_id: e.target.value })} options={[['', 'Không thuộc chiến dịch'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} /></Field>
          <div className="sm:col-span-2"><PickMany label="Sản phẩm" items={products} value={form.product_ids} onChange={(product_ids) => set({ product_ids })} empty="Chưa có sản phẩm nào." /></div>
          <Field label="Ghi chú" className="sm:col-span-2"><Textarea rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          {saved && (
            <section className="space-y-3 border-t pt-4 sm:col-span-2">
              <h3 className="font-semibold">Video</h3>
              {saved.video_id ? (
                <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 truncate">{saved.video_name}</span><Button asChild size="sm"><Link to={`/studio/${saved.video_id}`}><Clapperboard size={14} /> Mở trong Studio</Link></Button><Button size="sm" variant="ghost" icon={Unlink} loading={link.isPending} onClick={() => link.mutate(null)}>Bỏ gắn</Button></div>
              ) : videos.length ? (
                <>
                  <Select aria-label="Video để gắn" value={video ?? ''} onChange={(e) => setVideo(Number(e.target.value) || null)} options={[['', 'Chọn video trong thư viện'], ...videos.map((v): [number, string] => [v.id, v.name])]} />
                  <Checkbox label="Điền tiêu đề, chủ đề, hook và sản phẩm vào video" hint="Chỉ điền chỗ còn trống, không thay nội dung bạn đã viết" checked={copy} onChange={setCopy} />
                  <Button size="sm" icon={Film} disabled={!video} loading={link.isPending} onClick={() => link.mutate(video)}>Gắn video</Button>
                </>
              ) : <Notice>Thư viện chưa có video. Nhập video rồi quay lại gắn vào ý tưởng.</Notice>}
            </section>
          )}
        </div>
      </Drawer>
      {asking && (
        <TaskDialog
          title="Viết với AI"
          only={form.platform === 'youtube_long' ? ['long_form', 'hooks', 'script'] : ['script', 'hooks', 'review', 'comparison', 'long_form']}
          context={{ idea_id: saved?.id, niche_id: form.niche_id, account_id: form.account_id, product_ids: form.product_ids }}
          canUse={() => true}
          useLabel="Đưa vào ý tưởng"
          onClose={() => setAsking(false)}
          onUse={({ task, values }) => {
            const text = task.result === 'text' ? plain(values.text) : Object.entries(values).map(([id, v]) => `${task.fields[id]}:\n${plain(v)}`).join('\n\n')
            setForm((f) => (task.id === 'hooks' ? { ...f, notes: [f.notes, text].filter(Boolean).join('\n\n') } : { ...f, script: [f.script, text].filter(Boolean).join('\n\n') }))
            return Promise.resolve()
          }}
        />
      )}
    </>
  )
}
