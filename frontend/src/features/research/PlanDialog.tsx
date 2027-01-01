/** Spreads waiting ideas over the coming days. Dates are only saved after the user has looked at them. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { CalendarRange } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState, Notice } from '@/components/ui/display'
import { Chip, Field, Input, Segmented } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { toWall } from '@/lib/time'
import type { Plan } from '@/types/centers'

const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

export function PlanDialog({ onClose }: { onClose: () => void }) {
  const { zone } = useZone()
  const [start, setStart] = useState(toWall(new Date(), zone).slice(0, 10))
  const [days, setDays] = useState<'7' | '14' | '30'>('7')
  const [weekdays, setWeekdays] = useState([0, 1, 2, 3, 4, 5, 6])
  const [perDay, setPerDay] = useState(1)
  const [plan, setPlan] = useState<Plan | null>(null)
  const propose = useAction(() => api.post<Plan>('/ideas/plan', { start, days: Number(days), weekdays, per_day: perDay, idea_ids: [] }), { onDone: setPlan })
  const apply = useAction(() => api.post<{ saved: number }>('/ideas/plan/apply', { items: plan!.items.map(({ idea_id, planned_on }) => ({ idea_id, planned_on })) }), { success: (r) => `Đã xếp ngày cho ${r.saved} ý tưởng.`, refresh: ['ideas'], onDone: onClose })
  const change = (next: () => void) => (next(), setPlan(null))
  const move = (id: number, planned_on: string) => planned_on && setPlan({ ...plan!, items: plan!.items.map((i) => (i.idea_id === id ? { ...i, planned_on } : i)) })
  return (
    <Dialog open onClose={onClose} size="lg" title="Xếp kế hoạch" description="Phân các ý tưởng chưa có ngày vào lịch, ưu tiên cao trước và giữ thứ tự tập của loạt bài." footer={plan?.items.length ? <><Button onClick={() => setPlan(null)}>Xếp lại</Button><Button variant="primary" loading={apply.isPending} onClick={() => apply.mutate(undefined)}>Lưu {plan.items.length} ngày</Button></> : <Button variant="primary" icon={CalendarRange} loading={propose.isPending} disabled={!start || !weekdays.length} onClick={() => propose.mutate(undefined)}>Xếp thử</Button>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Bắt đầu"><Input type="date" value={start} onChange={(e) => change(() => setStart(e.target.value))} /></Field>
        <div className="space-y-1.5"><p className="text-support font-medium text-muted">Số ngày</p><Segmented label="Số ngày" value={days} onChange={(v) => change(() => setDays(v))} options={[{ value: '7', label: '7' }, { value: '14', label: '14' }, { value: '30', label: '30' }]} /></div>
        <Field label="Video mỗi ngày"><Input type="number" min={1} max={10} value={perDay} onChange={(e) => change(() => setPerDay(Math.min(10, Math.max(1, Number(e.target.value) || 1))))} /></Field>
        <div className="flex flex-wrap gap-1.5 sm:col-span-3" role="group" aria-label="Ngày trong tuần">{DAYS.map((d, i) => <Chip key={d} on={weekdays.includes(i)} onClick={() => change(() => setWeekdays(weekdays.includes(i) ? weekdays.filter((x) => x !== i) : [...weekdays, i].sort()))}>{d}</Chip>)}</div>
      </div>
      {plan && (
        <div className="mt-5 space-y-4 border-t pt-5">
          {plan.items.length ? <ul className="divide-y">{plan.items.map((i) => <li key={i.idea_id} className="flex flex-wrap items-center gap-3 py-2"><span className="min-w-40 flex-1 [overflow-wrap:anywhere]">{i.title}{plan.late.includes(i.idea_id) && <span className="block text-xs text-warn">Sau hạn chót</span>}</span><Input type="date" aria-label={`Ngày của ${i.title}`} className="w-40" value={i.planned_on} onChange={(e) => move(i.idea_id, e.target.value)} /></li>)}</ul> : <EmptyState icon={CalendarRange} title="Không có gì để xếp">Mọi ý tưởng đã có ngày, hoặc các ngày đã đủ số video.</EmptyState>}
          {plan.left_over > 0 && <Notice tone="warn">Còn {plan.left_over} ý tưởng chưa có chỗ. Tăng số ngày hoặc số video mỗi ngày.</Notice>}
          {plan.free_slots > 0 && <Notice>Còn trống {plan.free_slots} chỗ trong khoảng này.</Notice>}
          <p className="text-support text-muted">Đây là ngày làm việc dự kiến. Bài chỉ được đăng sau khi bạn duyệt và hẹn giờ.</p>
        </div>
      )}
    </Dialog>
  )
}
