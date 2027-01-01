/** Compare groups of posts at the same age. Shows numbers and limits, never a verdict. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Notice, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { PickMany } from '@/features/research/PickMany'
import { dateText } from '@/features/research/shared'
import { useAction, useSettings, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatNumber, formatPercent } from '@/lib/format'
import type { Tone } from '@/lib/labels'
import type { HistoryItem, Paged } from '@/types'
import type { Experiment, ExperimentFields } from '@/types/operations'

const VARIABLES: [string, string][] = [['hook', 'Câu mở đầu'], ['format', 'Kiểu video'], ['duration', 'Độ dài'], ['time', 'Giờ đăng'], ['audience', 'Người xem'], ['other', 'Khác']]
const WINDOWS: [string, string][] = [['24h', '24 giờ sau khi đăng'], ['72h', '72 giờ sau khi đăng'], ['7d', '7 ngày sau khi đăng']]
const STATES: Record<Experiment['status'], [string, Tone]> = { planned: ['Dự kiến', 'neutral'], running: ['Đang theo dõi', 'info'], done: ['Đã kết thúc', 'good'] }
/** Same keys as METRICS and YOUTUBE_METRICS in backend/app/services/analytics.py. */
const METRICS: Record<ExperimentFields['platform'], [string, string][]> = {
  facebook: [['views', 'Lượt xem'], ['reach', 'Người tiếp cận'], ['reactions', 'Cảm xúc'], ['comments', 'Bình luận'], ['shares', 'Chia sẻ'], ['avg_watch_time_ms', 'Thời gian xem trung bình'], ['engagement_rate', 'Tỷ lệ tương tác']],
  youtube: [['views', 'Lượt xem'], ['reactions', 'Lượt thích'], ['comments', 'Bình luận']],
}
const BLANK: ExperimentFields = { name: '', hypothesis: '', variable: 'hook', audience: '', campaign_id: '', platform: 'facebook', metric: 'views', window: '72h', success: '', review_on: null, arms: ['A', 'B'].map((n) => ({ label: `Nhóm ${n}`, note: '', history_ids: [], value: null })), status: 'planned', conclusion: '' }
const show = (metric: string, value: number | null) => value == null ? '—' : metric === 'engagement_rate' ? formatPercent(value) : metric.endsWith('_ms') ? `${formatNumber(Math.round(value / 100) / 10)} giây` : formatNumber(value)
const fields = (e: Experiment): ExperimentFields => ({
  ...(Object.fromEntries(Object.keys(BLANK).map((k) => [k, e[k as keyof Experiment]])) as unknown as ExperimentFields),
  arms: e.arms.map(({ label, note, history_ids, value }) => ({ label, note, history_ids, value })),
})

export function Experiments() {
  const { at } = useZone()
  const confirm = useConfirm()
  const query = useQuery({ queryKey: ['experiments'], queryFn: () => api.get<Experiment[]>('/experiments') })
  const [editing, setEditing] = useState<{ id: number | null; value: ExperimentFields } | null>(null)
  const remove = useAction((id: number) => api.delete(`/experiments/${id}`), { success: 'Đã xóa thử nghiệm.', refresh: ['experiments', 'workbench'] })
  const create = () => setEditing({ id: null, value: BLANK })
  const list = query.data
  return (
    <>
      {query.error && !list ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !list ? <RowsSkeleton /> : !list.length ? (
        <EmptyState icon={FlaskConical} title="Chưa có thử nghiệm nào" action={<Button variant="primary" icon={Plus} onClick={create}>Thêm thử nghiệm</Button>}>Ghi một giả thuyết, chia bài đã đăng thành hai nhóm, rồi xem số liệu ở cùng độ tuổi.</EmptyState>
      ) : (
        <>
          <div className="flex justify-end border-b px-5 py-3"><Button variant="primary" icon={Plus} onClick={create}>Thêm thử nghiệm</Button></div>
          <ul className="divide-y">
            {list.map((e) => (
              <li key={e.id} className="space-y-4 px-5 py-5">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <h3 className="font-semibold [overflow-wrap:anywhere]">{e.name}</h3>
                    <p className="mt-0.5 text-support text-muted">{[`So sánh ${e.metric_label.toLowerCase()}, ${WINDOWS.find(([w]) => w === e.window)![1]}`, e.review_on && `xem kết quả ${dateText(e.review_on)}`].filter(Boolean).join('. ')}</p>
                    {e.hypothesis && <p className="mt-2 max-w-3xl whitespace-pre-wrap [overflow-wrap:anywhere]">{e.hypothesis}</p>}
                  </div>
                  <Badge tone={STATES[e.status][1]}>{STATES[e.status][0]}</Badge>
                  <IconButton label={`Sửa ${e.name}`} icon={Pencil} onClick={() => setEditing({ id: e.id, value: fields(e) })} />
                  <IconButton label={`Xóa ${e.name}`} icon={Trash2} onClick={async () => { if (await confirm({ title: 'Xóa thử nghiệm này?', body: 'Ghi chép và kết luận bị xóa. Bài đăng và số liệu không đổi.', action: 'Xóa', danger: true })) remove.mutate(e.id) }} />
                </div>
                <div className="grid gap-5 md:grid-cols-2">
                  {e.arms.map((a, i) => (
                    <section key={i} className="min-w-0 rounded-lg border">
                      <div className="flex items-baseline justify-between gap-3 border-b px-3.5 py-2.5"><h4 className="min-w-0 truncate font-medium">{a.label}</h4>{e.platform === 'facebook' && <p className="shrink-0 text-support text-muted">Trung bình <span className="font-semibold tabular-nums text-ink">{show(e.metric, a.average)}</span></p>}</div>
                      {a.note && <p className="px-3.5 pt-2.5 text-support text-muted">{a.note}</p>}
                      <ul className="px-3.5 py-2">
                        {a.posts.map((p) => <li key={p.history_id} className="flex justify-between gap-3 py-1 text-support"><span className="min-w-0 truncate" title={`${p.title}, ${at(p.published_at)}`}>{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" className="hover:underline">{p.title || 'Không có tiêu đề'}</a> : p.title || 'Không có tiêu đề'}</span><span className="shrink-0 tabular-nums">{p.value == null ? <span className="text-muted">{p.reason}</span> : show(e.metric, p.value)}</span></li>)}
                        {!a.posts.length && <li className="py-1 text-support text-muted">Chưa gắn bài nào.</li>}
                        {a.value != null && <li className="flex justify-between gap-3 border-t py-1.5 text-support"><span className="text-muted">Số bạn tự nhập</span><span className="tabular-nums">{formatNumber(a.value)}</span></li>}
                      </ul>
                    </section>
                  ))}
                </div>
                <ul className="list-disc space-y-0.5 pl-5 text-support text-muted">{e.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                {e.conclusion && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]"><span className="font-medium">Kết luận của bạn: </span>{e.conclusion}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      {editing && <ExperimentDialog {...editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function ExperimentDialog({ id, value, onClose }: { id: number | null; value: ExperimentFields; onClose: () => void }) {
  const { at } = useZone()
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const [form, setForm] = useState(value)
  const set = (change: Partial<ExperimentFields>) => setForm({ ...form, ...change })
  const posts = useQuery({ queryKey: ['history', 'picker', form.platform], queryFn: () => api.get<Paged<HistoryItem>>('/publishing/history', { platform: form.platform, page_size: 200 }) }).data?.items ?? []
  const save = useAction(() => (id ? api.put(`/experiments/${id}`, form) : api.post('/experiments', form)), { success: 'Đã lưu thử nghiệm.', refresh: ['experiments', 'workbench'], onDone: onClose })
  const arm = (i: number, change: Partial<ExperimentFields['arms'][number]>) => set({ arms: form.arms.map((a, n) => (n === i ? { ...a, ...change } : a)) })
  return (
    <Dialog open onClose={onClose} size="lg" title={id ? 'Sửa thử nghiệm' : 'Thêm thử nghiệm'} footer={<><Button onClick={onClose}>Quay lại</Button><Button variant="primary" disabled={!form.name.trim() || form.arms.some((a) => !a.label.trim())} loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu thử nghiệm</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên thử nghiệm" className="sm:col-span-2"><Input maxLength={200} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Giả thuyết" className="sm:col-span-2"><Textarea rows={2} placeholder="Ví dụ: mở đầu bằng câu hỏi giữ người xem lâu hơn" value={form.hypothesis} onChange={(e) => set({ hypothesis: e.target.value })} /></Field>
          <Field label="Điều khác nhau giữa các nhóm"><Select value={form.variable} onChange={(e) => set({ variable: e.target.value })} options={VARIABLES} /></Field>
          <Field label="Người xem"><Input maxLength={500} value={form.audience} onChange={(e) => set({ audience: e.target.value })} /></Field>
          <Field label="Nền tảng" hint="Đổi nền tảng sẽ bỏ các bài đã chọn"><Select value={form.platform} onChange={(e) => set({ platform: e.target.value as ExperimentFields['platform'], metric: 'views', arms: form.arms.map((a) => ({ ...a, history_ids: [] })) })} options={[['facebook', 'Facebook'], ['youtube', 'YouTube']]} /></Field>
          {campaigns.length > 0 && <Field label="Chiến dịch"><Select value={form.campaign_id} onChange={(e) => set({ campaign_id: e.target.value })} options={[['', 'Không dùng'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} /></Field>}
          <Field label="Chỉ số"><Select value={form.metric} onChange={(e) => set({ metric: e.target.value })} options={METRICS[form.platform]} /></Field>
          <Field label="Đo lúc"><Select value={form.window} onChange={(e) => set({ window: e.target.value as ExperimentFields['window'] })} options={WINDOWS} /></Field>
          <Field label="Thế nào là thành công"><Input maxLength={2000} value={form.success} onChange={(e) => set({ success: e.target.value })} /></Field>
          <Field label="Ngày xem kết quả"><Input type="date" value={form.review_on ?? ''} onChange={(e) => set({ review_on: e.target.value || null })} /></Field>
        </div>
        <Notice>Mỗi nhóm nên là các video khác nhau. Đăng nhiều bản gần giống một video dễ bị nền tảng giảm phân phối.</Notice>
        {form.arms.map((a, i) => (
          <fieldset key={i} className="space-y-3 rounded-lg border p-4">
            <legend className="px-1 font-medium">Nhóm {i + 1}</legend>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
              <Field label="Tên nhóm"><Input maxLength={200} value={a.label} onChange={(e) => arm(i, { label: e.target.value })} /></Field>
              <Field label="Mô tả"><Input maxLength={2000} value={a.note} onChange={(e) => arm(i, { note: e.target.value })} /></Field>
              {form.arms.length > 2 && <IconButton className="self-end" label={`Bỏ nhóm ${i + 1}`} icon={Trash2} onClick={() => set({ arms: form.arms.filter((_, n) => n !== i) })} />}
            </div>
            <PickMany label="Bài đã đăng" items={posts.filter((p) => a.history_ids.includes(p.id) || !form.arms.some((x) => x.history_ids.includes(p.id))).map((p) => ({ id: p.id, name: `${p.title || 'Không có tiêu đề'}, ${at(p.published_at)}` }))} value={a.history_ids} onChange={(history_ids) => arm(i, { history_ids })} empty="Chưa có bài nào trên nền tảng này." />
            <Field label="Số bạn tự nhập" hint="Khi ứng dụng không có số liệu này" className="sm:w-60"><Input type="number" value={a.value ?? ''} onChange={(e) => arm(i, { value: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          </fieldset>
        ))}
        {form.arms.length < 6 && <Button icon={Plus} onClick={() => set({ arms: [...form.arms, { label: `Nhóm ${'ABCDEF'[form.arms.length]}`, note: '', history_ids: [], value: null }] })}>Thêm nhóm</Button>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trạng thái"><Select value={form.status} onChange={(e) => set({ status: e.target.value as ExperimentFields['status'] })} options={Object.entries(STATES).map(([k, [label]]) => [k, label])} /></Field>
          <Field label="Kết luận của bạn" hint="Cần có khi kết thúc thử nghiệm" className="sm:col-span-2"><Textarea rows={2} value={form.conclusion} onChange={(e) => set({ conclusion: e.target.value })} /></Field>
        </div>
      </div>
    </Dialog>
  )
}
