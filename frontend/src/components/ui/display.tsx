/** Read-only building blocks. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as P from '@radix-ui/react-progress'
import * as RTabs from '@radix-ui/react-tabs'
import { AlertTriangle, ArrowRight, ChevronLeft, ChevronRight, CircleAlert, Info, RotateCw, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { statusInfo, type Tone } from '@/lib/labels'
import { cn } from '@/lib/utils'

export function PageHeader({ title, note, actions }: { title: string; note?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-heading mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="text-title font-semibold tracking-[-0.03em]">{title}</h1>
        {note && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{note}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Panel(props: { id?: string; title?: string; note?: ReactNode; actions?: ReactNode; className?: string; flush?: boolean; children: ReactNode }) {
  return (
    <section id={props.id} className={cn('workspace-panel scroll-mt-6 min-w-0 rounded-xl border bg-panel shadow-card', props.className)}>
      {props.title && (
        <div className="flex min-h-[3.25rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-5 py-2.5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em]">{props.title}</h2>
            {props.note && <p className="mt-0.5 text-support text-muted">{props.note}</p>}
          </div>
          {props.actions}
        </div>
      )}
      <div className={cn(!props.flush && 'p-5')}>{props.children}</div>
    </section>
  )
}

export const tones: Record<Tone, string> = {
  neutral: 'text-muted',
  accent: 'text-accent-soft',
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
}

export const tints: Record<Tone, string> = {
  neutral: 'bg-raised text-muted',
  accent: 'bg-accent/15 text-accent-soft',
  good: 'bg-good/10 text-good',
  warn: 'bg-warn/10 text-warn',
  bad: 'bg-bad/10 text-bad',
  info: 'bg-info/10 text-info',
}

/** Calendar entries: a coloured edge on a quiet fill. */
export const eventTint: Record<Tone, string> = {
  neutral: 'border-muted/60 bg-raised',
  accent: 'border-chart bg-accent/15',
  good: 'border-good bg-good/10',
  warn: 'border-warn bg-warn/10',
  bad: 'border-bad bg-bad/10',
  info: 'border-info bg-info/10',
}

/** The way from a summary to the page with everything. */
export const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="flex min-h-8 items-center gap-1 rounded text-support font-medium text-accent-soft hover:underline">
    {children} <ArrowRight size={14} />
  </Link>
)

export function Badge({ tone = 'neutral', icon: Icon, className, children }: { tone?: Tone; icon?: LucideIcon; className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium', tints[tone], className)}>
      {Icon && <Icon size={12} strokeWidth={2.25} />}
      {children}
    </span>
  )
}

/** Icon and words carry the state; colour only repeats it. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { label, tone, icon: Icon } = statusInfo(status)
  const moving = ['processing', 'running', 'posting'].includes(status) ? 'animate-spin' : status === 'uploading' ? 'animate-pulse' : ''
  return (
    <span className={cn('inline-flex h-[22px] max-w-full items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium', tints[tone], className)}>
      <Icon size={12} strokeWidth={2.25} className={cn('shrink-0', moving)} />
      <span className="truncate">{label}</span>
    </span>
  )
}

export function Metric(props: { label: string; value: ReactNode; icon: LucideIcon; tone?: Tone; note?: ReactNode; to?: string; loading?: boolean; className?: string }) {
  const { icon: Icon, tone = 'neutral' } = props
  const body = (
    <>
      <span className="metric-label block truncate text-support font-medium text-muted" title={props.label}>{props.label}</span>
      <span className="metric-row mt-2 flex items-end justify-between gap-2">
        <span className="metric-value block min-w-0 break-words text-metric font-semibold tabular-nums">{props.loading ? <Skeleton className="h-9 w-14" /> : props.value}</span>
        <span className={cn('metric-icon mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tints[tone])} aria-hidden>
          <Icon size={16} />
        </span>
      </span>
      {props.note && <span className="mt-1 block text-xs leading-relaxed text-muted">{props.note}</span>}
    </>
  )
  const box = cn('workspace-panel block min-w-0 rounded-xl border bg-panel p-4 shadow-card', props.className)
  return props.to ? (
    <Link to={props.to} className={cn(box, 'transition-colors hover:border-accent-soft/60 hover:bg-raised/60')}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  )
}

/** Unknown images fall back to the first letter. */
export function Avatar({ name, src, className }: { name: string; src?: string; className?: string }) {
  const [broken, setBroken] = useState(false)
  return (
    <span aria-hidden className={cn('flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent/15 text-sm font-semibold text-accent-soft', className)}>
      {src && !broken ? <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-raised px-1.5 font-sans text-micro font-medium text-muted">{children}</kbd>
)

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'bad'; title?: string; children?: ReactNode }) {
  const Icon = { info: Info, warn: AlertTriangle, bad: CircleAlert }[tone]
  const color = { info: 'border-info/30 bg-info/5', warn: 'border-warn/30 bg-warn/5', bad: 'border-bad/30 bg-bad/5' }[tone]
  return (
    <div role={tone === 'bad' ? 'alert' : undefined} className={cn('flex gap-3 rounded-lg border px-3.5 py-3 text-support', color)}>
      <Icon size={16} className={cn('mt-0.5 shrink-0', tones[tone])} />
      <div className="min-w-0 flex-1 space-y-1 leading-relaxed [overflow-wrap:anywhere]">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className="text-muted">{children}</div>}
      </div>
    </div>
  )
}

export function EmptyState(props: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-9 text-center sm:py-12">
      <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent-soft/25 bg-accent/10 text-accent-soft">
        <props.icon size={22} strokeWidth={1.6} />
      </span>
      <p className="text-base font-semibold">{props.title}</p>
      {props.children && <div className="max-w-sm text-balance text-sm leading-relaxed text-muted">{props.children}</div>}
      {props.action && <div className="mt-3 flex flex-wrap justify-center gap-2">{props.action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const known = error instanceof ApiError
  return (
    <EmptyState
      icon={CircleAlert}
      title={known ? error.message : 'Không tải được dữ liệu.'}
      action={
        onRetry && (
          <Button icon={RotateCw} onClick={onRetry}>
            Thử lại
          </Button>
        )
      }
    >
      {known && error.hint}
    </EmptyState>
  )
}

export const Skeleton = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn('skeleton block rounded-lg', className)} />
)

export const RowsSkeleton = ({ rows = 5 }: { rows?: number }) => (
  <div className="space-y-2 p-4" aria-label="Đang tải" role="status">
    {Array.from({ length: rows }, (_, i) => (
      <Skeleton key={i} className="h-10" />
    ))}
  </div>
)

export function Progress({ value, label }: { value: number; label: string }) {
  const percent = Math.round(value * 100)
  return (
    <div className="flex items-center gap-2.5">
      <P.Root value={percent} aria-label={label} className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-raised">
        <P.Indicator className="h-full rounded-full bg-chart transition-[width] duration-300 ease-out" style={{ width: `${percent}%` }} />
      </P.Root>
      <span className="w-9 text-right text-xs tabular-nums text-muted">{percent}%</span>
    </div>
  )
}

export function Tabs(props: {
  value: string
  onChange: (value: string) => void
  tabs: { id: string; label: string; badge?: ReactNode; content: ReactNode }[]
  className?: string
  keepMounted?: boolean
}) {
  return (
    <RTabs.Root value={props.value} onValueChange={props.onChange} className={cn('flex min-h-0 flex-col', props.className)}>
      <RTabs.List className="relative flex shrink-0 gap-1 overflow-x-auto border-b px-2">
        {props.tabs.map((tab) => (
          <RTabs.Trigger
            key={tab.id}
            value={tab.id}
            className="-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 py-3 text-sm text-muted transition-colors hover:text-ink data-[state=active]:border-accent-soft focus-visible:ring-inset data-[state=active]:font-semibold data-[state=active]:text-accent-soft"
          >
            {tab.label}
            {tab.badge != null && tab.badge !== 0 && (
              <span className="rounded-md bg-raised px-1.5 text-xs font-medium tabular-nums text-muted">{tab.badge}</span>
            )}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {props.tabs.map((tab) => (
        <RTabs.Content
          key={tab.id}
          value={tab.id}
          forceMount={props.keepMounted || undefined}
          className="relative min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
        >
          {tab.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  )
}

export function Pager(props: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(props.total / props.pageSize))
  if (pages === 1) return null
  return (
    <nav className="flex items-center justify-end gap-2 px-4 py-3 text-xs text-muted" aria-label="Phân trang">
      Trang {props.page}/{pages}, tổng {props.total}
      <IconButton label="Trang trước" icon={ChevronLeft} disabled={props.page <= 1} onClick={() => props.onChange(props.page - 1)} />
      <IconButton label="Trang sau" icon={ChevronRight} disabled={props.page >= pages} onClick={() => props.onChange(props.page + 1)} />
    </nav>
  )
}

export const Th = ({ children, right }: { children?: ReactNode; right?: boolean }) => (
  <th className={cn('whitespace-nowrap px-4 py-3 text-xs font-semibold text-muted first:pl-5 last:pr-5', right ? 'text-right' : 'text-left')}>{children}</th>
)
export const Td = ({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) => (
  <td className={cn('px-4 py-3 align-middle first:pl-5 last:pr-5', right && 'text-right tabular-nums', className)}>{children}</td>
)
export const Table = ({ head, children }: { head: ReactNode; children: ReactNode }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="border-b bg-raised/60">
        <tr>{head}</tr>
      </thead>
      <tbody className="divide-y [&>tr:hover]:bg-raised/50">{children}</tbody>
    </table>
  </div>
)
