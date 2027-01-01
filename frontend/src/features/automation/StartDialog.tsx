/** Input, options and steps of a new run. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Hand, Play } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { PickMany } from '@/features/research/PickMany'
import { useNiches, useProducts } from '@/features/research/shared'
import { useAccounts, useAction, useSettings } from '@/hooks/data'
import { api } from '@/lib/api'
import { PLATFORM_NAMES } from '@/lib/labels'
import type { BrandKit, Paged, Video } from '@/types'
import type { Run, RunTemplate } from '@/types/operations'

export function StartDialog({ template, onClose, onStarted }: { template: RunTemplate; onClose: () => void; onStarted: (run: Run) => void }) {
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }), enabled: template.needs === 'video' }).data?.items
  const kits = useQuery({ queryKey: ['brand-kits'], queryFn: () => api.get<BrandKit[]>('/brand-kits') }).data ?? []
  const products = useProducts()
  const niches = useNiches().data ?? []
  const accounts = (useAccounts().data?.items ?? []).filter((a) => a.status !== 'disconnected')
  const model = useSettings().data?.values.ollama_model
  const [off, setOff] = useState<string[]>([])
  const [form, setForm] = useState({
    name: '', video_id: null as number | null, product_ids: [] as number[], account_ids: [] as number[], niche_id: null as number | null, brand_kit_id: null as number | null,
    youtube_preset: 'youtube_shorts', seconds: 30, count: 5, ai_clips: false, language: 'vi', wish: '', retries: 1,
  })
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change })
  const start = useAction(() => api.post<Run>('/automation/runs', { ...form, template: template.id, off }), { success: 'Đã bắt đầu quy trình.', refresh: ['automation', 'workbench', 'tasks'], onDone: onStarted })
  const clips = template.id === 'clips'
  const writes = template.id !== 'weekly'
  const number = (key: 'seconds' | 'count' | 'retries', label: string, min: number, max: number, hint?: string) => (
    <Field label={label} hint={hint}><Input type="number" min={min} max={max} value={form[key]} onChange={(e) => set({ [key]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })} /></Field>
  )
  const missing = template.needs === 'video' && !form.video_id ? 'Chọn một video.'
    : template.needs === 'product' && !form.product_ids.length ? 'Chọn ít nhất một sản phẩm.'
    : template.id === 'platforms' && !form.account_ids.length ? 'Chọn ít nhất một Page hoặc kênh.' : ''
  return (
    <Dialog open onClose={onClose} size="lg" title={template.name} description={template.description}
      footer={<><span className="mr-auto self-center text-support text-muted">{missing}</span><Button onClick={onClose}>Quay lại</Button><Button variant="primary" icon={Play} disabled={Boolean(missing)} loading={start.isPending} onClick={() => start.mutate(undefined)}>Bắt đầu</Button></>}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {template.needs === 'video' && (videos && !videos.length ? <Notice tone="warn">Thư viện chưa có video. <Link className="text-accent-soft hover:underline" to="/library?import=1">Nhập video</Link></Notice> : (
            <Field label="Video nguồn"><Select value={form.video_id ?? ''} onChange={(e) => set({ video_id: Number(e.target.value) || null })} options={[['', 'Chọn video'], ...(videos ?? []).map((v): [number, string] => [v.id, v.name])]} /></Field>
          ))}
          {writes && <PickMany label="Sản phẩm" items={products} value={form.product_ids} onChange={(product_ids) => set({ product_ids })} empty="Chưa có sản phẩm nào trong Affiliate Manager." />}
          {writes && <PickMany label="Page và kênh" items={accounts.map((a) => ({ id: a.id, name: `${a.name} (${PLATFORM_NAMES[a.platform]})` }))} value={form.account_ids} onChange={(account_ids) => set({ account_ids })} empty="Chưa kết nối Page hoặc kênh nào." />}
          {clips && <div className="grid grid-cols-2 gap-4">{number('seconds', 'Độ dài mỗi clip', 5, 600, 'Tính bằng giây')}{number('count', 'Số đoạn gợi ý', 1, 20)}</div>}
          {clips && kits.length > 0 && <Field label="Brand Kit"><Select value={form.brand_kit_id ?? ''} onChange={(e) => set({ brand_kit_id: Number(e.target.value) || null })} options={[['', 'Không dùng'], ...kits.map((k): [number, string] => [k.id, k.name])]} /></Field>}
          {clips && <Checkbox label="Nhờ AI chọn đoạn theo lời thoại" hint="Tắt: dựa vào khoảng lặng và chuyển cảnh" checked={form.ai_clips} onChange={(ai_clips) => set({ ai_clips })} />}
          {template.id === 'products' && number('count', 'Số ý tưởng', 1, 20)}
          {template.id === 'products' && niches.length > 0 && <Field label="Ngách"><Select value={form.niche_id ?? ''} onChange={(e) => set({ niche_id: Number(e.target.value) || null })} options={[['', 'Không dùng'], ...niches.map((n): [number, string] => [n.id, n.name])]} /></Field>}
          {template.id === 'platforms' && <Field label="Loại video YouTube"><Select value={form.youtube_preset} onChange={(e) => set({ youtube_preset: e.target.value })} options={[['youtube_shorts', 'Shorts, khổ dọc'], ['youtube_long', 'Video dài, khổ ngang']]} /></Field>}
          {writes && <Field label="Yêu cầu thêm cho AI"><Textarea rows={2} maxLength={2000} value={form.wish} onChange={(e) => set({ wish: e.target.value })} /></Field>}
        </div>
        <div className="min-w-0 space-y-4">
          <Field label="Tên quy trình"><Input maxLength={200} placeholder={template.name} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <fieldset>
            <legend className="mb-1.5 text-support font-medium text-muted">Các bước</legend>
            <ol className="divide-y rounded-lg border">
              {template.steps.map((s) => (
                <li key={s.id} className="px-3.5 py-2.5">
                  {s.gate ? (
                    <div className="flex items-start gap-2.5"><Hand size={16} className="mt-0.5 shrink-0 text-muted" aria-label="Bước bắt buộc" /><p className="min-w-0 text-sm leading-5">{s.label}<span className="mt-0.5 block text-xs text-muted">{s.note}</span></p></div>
                  ) : <Checkbox label={s.label} hint={s.note} checked={!off.includes(s.id)} onChange={(on) => setOff(on ? off.filter((x) => x !== s.id) : [...off, s.id])} />}
                </li>
              ))}
            </ol>
          </fieldset>
          {clips && number('retries', 'Tự thử lại khi dựng lỗi', 0, 3, 'Số lần cho mỗi clip')}
          {writes && !model && <p className="text-support text-muted">Chưa chọn mô hình Ollama. Khi cần viết, quy trình dừng lại để bạn dán câu trả lời từ AI khác.</p>}
        </div>
      </div>
    </Dialog>
  )
}
