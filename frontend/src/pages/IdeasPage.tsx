/** Backlog and plan. Stages after editing come from the real video, so a card cannot claim to be published. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { CalendarDays, CalendarRange, Columns3, Film, Lightbulb, Plus, Rows3, Sparkles, TriangleAlert } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, PageHeader, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Chip, SearchInput, Segmented, Select } from '@/components/ui/form'
import { TaskDialog } from '@/features/ai/TaskRunner'
import { AccountFilter } from '@/features/jobs/dialogs'
import { IdeaDialog } from '@/features/research/IdeaDialog'
import { PlanDialog } from '@/features/research/PlanDialog'
import { BLANK_IDEA, dateText, placeName, PLACES, PRIORITIES, useIdeas, useNiches } from '@/features/research/shared'
import { useAction, useDebounced, useStored, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Tone } from '@/lib/labels'
import { addDays, toWall } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Idea, IdeaFields } from '@/types/centers'

export default function IdeasPage() {
  const { zone } = useZone()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useStored<'board' | 'list'>('ideas-view', 'board')
  const [filter, setFilter] = useState({ platform: '', account_id: '', series: '' })
  const [when, setWhen] = useState('')
  const [archived, setArchived] = useState(false)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Idea | IdeaFields | null>(null)
  const [planning, setPlanning] = useState(false)
  const [asking, setAsking] = useState(false)
  const niche = params.get('niche') ?? ''
  const niches = useNiches().data ?? []
  const today = toWall(new Date(), zone).slice(0, 10)
  const until = when ? addDays(`${today}T00:00`, Number(when) - 1).slice(0, 10) : ''
  const query = useIdeas({ ...filter, niche_id: niche, search: useDebounced(search), since: when && today, until, archived: archived ? 'true' : '' })
  const move = useAction(({ id, stage }: { id: number; stage: string }) => api.patch(`/ideas/${id}`, { stage }), { refresh: ['ideas'] })
  const add = useAction((items: IdeaFields[]) => api.post<Idea[]>('/ideas', { items: items.map((i) => ({ ...i, niche_id: i.niche_id ?? (Number(niche) || null) })) }), { success: (r) => `Đã thêm ${r.length} ý tưởng.`, refresh: ['ideas'] })
  const data = query.data
  const filtered = Boolean(filter.platform || filter.account_id || filter.series || niche || when || search || archived)
  const create = () => setEditing({ ...BLANK_IDEA, niche_id: Number(niche) || null })
  const overdue = (idea: Idea) => Boolean(idea.deadline && idea.deadline < today && !['published', 'measured'].includes(idea.stage))
  return (
    <>
      <PageHeader
        title="Ý tưởng và kế hoạch"
        actions={<><Button icon={Sparkles} onClick={() => setAsking(true)}>Thêm từ AI</Button><Button icon={CalendarRange} onClick={() => setPlanning(true)}>Xếp kế hoạch</Button><Button variant="primary" icon={Plus} onClick={create}>Thêm ý tưởng</Button></>}
      />
      <div className="filter-bar" role="group" aria-label="Lọc ý tưởng">
        <SearchInput label="Tìm ý tưởng" className="w-full sm:w-52" value={search} onChange={setSearch} />
        <Select aria-label="Nơi đăng" className="w-44" value={filter.platform} onChange={(e) => setFilter({ ...filter, platform: e.target.value })} options={[['', 'Mọi nơi đăng'], ...PLACES.slice(1)]} />
        <AccountFilter value={filter.account_id} onChange={(account_id) => setFilter({ ...filter, account_id })} />
        {niches.length > 0 && <Select aria-label="Ngách" className="w-40" value={niche} onChange={(e) => setParams(e.target.value ? { niche: e.target.value } : {}, { replace: true })} options={[['', 'Mọi ngách'], ...niches.map((n): [number, string] => [n.id, n.name])]} />}
        {Boolean(data?.series.length) && <Select aria-label="Loạt bài" className="w-40" value={filter.series} onChange={(e) => setFilter({ ...filter, series: e.target.value })} options={[['', 'Mọi loạt bài'], ...data!.series.map((s): [string, string] => [s, s])]} />}
        <Select aria-label="Ngày dự kiến" className="w-44" value={when} onChange={(e) => setWhen(e.target.value)} options={[['', 'Mọi ngày'], ['1', 'Hôm nay'], ['7', '7 ngày tới'], ['30', '30 ngày tới']]} />
        <Chip on={archived} onClick={() => setArchived(!archived)}>Đã lưu trữ</Chip>
        <div className="ml-auto flex items-center gap-2"><Button asChild variant="ghost"><Link to="/calendar"><CalendarDays size={15} /> Xem trên lịch</Link></Button><Segmented label="Kiểu hiển thị" value={view} onChange={setView} options={[{ value: 'board', label: 'Dạng bảng cột', icon: Columns3, iconOnly: true }, { value: 'list', label: 'Dạng danh sách', icon: Rows3, iconOnly: true }]} /></div>
      </div>
      {query.error ? <Panel><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Panel> : !data ? <RowsSkeleton /> : !data.items.length ? (
        <Panel><EmptyState icon={Lightbulb} title={filtered ? 'Không có ý tưởng nào khớp' : 'Chưa có ý tưởng nào'} action={!filtered && <><Button variant="primary" icon={Plus} onClick={create}>Thêm ý tưởng</Button><Button icon={Sparkles} onClick={() => setAsking(true)}>Thêm từ AI</Button></>}>{!filtered && 'Ghi ý tưởng, viết kịch bản, rồi gắn vào video khi bạn đã quay xong.'}</EmptyState></Panel>
      ) : view === 'board' ? (
        <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-4" tabIndex={0} role="group" aria-label="Bảng ý tưởng theo giai đoạn">
          {Object.entries(data.stages).map(([stage, label], index) => (
            <Column key={stage} label={label} tone={stageTone(index)} count={data.items.filter((i) => i.stage === stage).length} accepts={data.manual_stages.includes(stage)} onDrop={(id) => data.items.some((i) => i.id === id && i.stage !== stage && !i.stage_derived) && move.mutate({ id, stage })}>
              {data.items.filter((i) => i.stage === stage).map((idea) => <Card key={idea.id} idea={idea} overdue={overdue(idea)} onOpen={() => setEditing(idea)} />)}
            </Column>
          ))}
        </div>
      ) : (
        <Panel flush>
          <Table head={<><Th>Ý tưởng</Th><Th>Giai đoạn</Th><Th>Nơi đăng</Th><Th>Ưu tiên</Th><Th right>Ngày dự kiến</Th><Th right>Hạn chót</Th></>}>
            {data.items.map((i) => (
              <tr key={i.id}>
                <Td className="min-w-60"><button type="button" className="text-left font-medium hover:text-accent-soft" onClick={() => setEditing(i)}>{i.title}</button>{i.series && <span className="block text-xs text-muted">{i.series}{i.episode && `, tập ${i.episode}`}</span>}</Td>
                <Td className="whitespace-nowrap"><Badge tone={stageTone(Object.keys(data.stages).indexOf(i.stage))}>{data.stages[i.stage]}</Badge>{i.problem && <Badge tone="warn" className="ml-2" icon={TriangleAlert}>Cần kiểm tra</Badge>}</Td>
                <Td className="whitespace-nowrap">{i.platform ? placeName(i.platform) : '—'}</Td>
                <Td><Badge tone={PRIORITIES[i.priority][1]}>{PRIORITIES[i.priority][0]}</Badge></Td>
                <Td right className="whitespace-nowrap">{dateText(i.planned_on) || '—'}</Td>
                <Td right className={cn('whitespace-nowrap', overdue(i) && 'text-warn')}>{dateText(i.deadline) || '—'}{overdue(i) && <span className="block text-xs">Quá hạn</span>}</Td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
      {editing && <IdeaDialog key={'id' in editing ? editing.id : 'new'} idea={editing} onClose={() => setEditing(null)} />}
      {planning && <PlanDialog onClose={() => setPlanning(false)} />}
      {asking && <TaskDialog title="Thêm ý tưởng từ AI" only={['ideas', 'series']} context={{ niche_id: Number(niche) || null }} canUse={() => true} onClose={() => setAsking(false)} onUse={({ ideas }) => add.mutateAsync(ideas)} />}
    </>
  )
}

/** Ten stages in three steps of work: preparing, producing, out in the world. */
const stageTone = (index: number): Tone => (index < 3 ? 'neutral' : index < 6 ? 'info' : index < 8 ? 'accent' : 'good')
const EDGE: Record<Tone, string> = { neutral: 'bg-faint', info: 'bg-info', accent: 'bg-chart', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad' }

function Column({ label, tone, count, accepts, onDrop, children }: { label: string; tone: Tone; count: number; accepts: boolean; onDrop: (id: number) => void; children: React.ReactNode }) {
  const [over, setOver] = useState(false)
  const handlers = accepts ? {
    onDragOver: (e: DragEvent) => (e.preventDefault(), setOver(true)),
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => (e.preventDefault(), setOver(false), onDrop(Number(e.dataTransfer.getData('text/plain')))),
  } : {}
  return (
    <section aria-label={label} className={cn('flex w-[17rem] shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-sidebar transition-colors', over && 'border-accent-soft bg-accent/10')} {...handlers}>
      <span aria-hidden className={cn('h-[3px]', EDGE[tone])} />
      <h2 className="flex items-center justify-between px-3.5 py-3 text-support font-semibold">{label}<span className="min-w-6 rounded-md bg-raised px-1.5 text-center text-xs font-medium leading-5 tabular-nums text-muted">{count}</span></h2>
      <div className="min-h-24 flex-1 space-y-2 px-2 pb-2">{children}</div>
    </section>
  )
}

function Card({ idea, overdue, onOpen }: { idea: Idea; overdue: boolean; onOpen: () => void }) {
  return (
    <button type="button" draggable={!idea.stage_derived} onDragStart={(e) => e.dataTransfer.setData('text/plain', String(idea.id))} onClick={onOpen} className={cn('workspace-panel block w-full rounded-lg border bg-panel p-3 text-left shadow-card transition-colors hover:border-accent-soft/60', idea.priority === 'high' && 'border-l-[3px] border-l-warn', !idea.stage_derived && 'cursor-grab active:cursor-grabbing')}>
      <span className="line-clamp-3 font-medium [overflow-wrap:anywhere]">{idea.title}</span>
      {idea.hook && <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">{idea.hook}</span>}
      {idea.series && <span className="mt-1 block truncate text-xs text-muted">{idea.series}{idea.episode && `, tập ${idea.episode}`}</span>}
      <span className="mt-2 flex flex-wrap gap-1.5">
        {idea.platform && <Badge>{placeName(idea.platform)}</Badge>}
        {idea.priority === 'high' && <Badge tone="warn">Ưu tiên cao</Badge>}
        {idea.video_id && <Badge icon={Film}>Có video</Badge>}
        {idea.problem && <Badge tone="bad" icon={TriangleAlert}>Cần kiểm tra</Badge>}
      </span>
      {(idea.planned_on || idea.deadline) && <span className="mt-2 block text-xs tabular-nums text-muted">{[idea.planned_on && `Dự kiến ${dateText(idea.planned_on)}`, idea.deadline && `hạn ${dateText(idea.deadline)}`].filter(Boolean).join(', ')}{overdue && <span className="text-warn"> (quá hạn)</span>}</span>}
    </button>
  )
}
