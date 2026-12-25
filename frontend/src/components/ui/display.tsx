/** Read-only building blocks. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as P from '@radix-ui/react-progress'
import * as RTabs from '@radix-ui/react-tabs'
import { AlertTriangle, ChevronLeft, ChevronRight, CircleAlert, Info, RotateCw, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { statusInfo, type Tone } from '@/lib/labels'
import { cn } from '@/lib/utils'

export function PageHeader({ title, note, actions }: { title: string; note?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {note && <p className="mt-1 max-w-2xl text-sm text-muted">{note}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Panel(props: { title?: string; actions?: ReactNode; className?: string; flush?: boolean; children: ReactNode }) {
  return (
    <section className={cn('rounded-lg border bg-panel', props.className)}>
      {props.title && (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2">
          <h2 className="text-sm font-semibold">{props.title}</h2>
          {props.actions}
        </div>
      )}
      <div className={cn(!props.flush && 'p-4')}>{props.children}</div>
    </section>
  )
}

const tones: Record<Tone, string> = {
  neutral: 'text-muted',
  accent: 'text-accent-soft',
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { label, tone, icon: Icon } = statusInfo(status)
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium', tones[tone], className)}>
      <Icon size={13} className={cn(status === 'uploading' || status === 'running' ? 'animate-pulse' : '')} />
      {label}
    </span>
  )
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'bad'; title?: string; children?: ReactNode }) {
  const Icon = { info: Info, warn: AlertTriangle, bad: CircleAlert }[tone]
  const color = { info: 'border-info/30 bg-info/5', warn: 'border-warn/30 bg-warn/5', bad: 'border-bad/30 bg-bad/5' }[tone]
  return (
    <div role={tone === 'bad' ? 'alert' : undefined} className={cn('flex gap-3 rounded-md border px-3.5 py-3 text-sm', color)}>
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
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <props.icon size={28} strokeWidth={1.5} className="mb-1 text-muted" />
      <p className="font-medium">{props.title}</p>
      {props.children && <div className="max-w-md text-sm leading-relaxed text-muted">{props.children}</div>}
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
  <div aria-hidden className={cn('animate-pulse rounded-md bg-raised', className)} />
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
    <div className="flex items-center gap-2">
      <P.Root value={percent} aria-label={label} className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-raised">
        <P.Indicator className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${percent}%` }} />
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
      <RTabs.List className="flex shrink-0 gap-1 overflow-x-auto border-b px-2">
        {props.tabs.map((tab) => (
          <RTabs.Trigger
            key={tab.id}
            value={tab.id}
            className="-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 py-2.5 text-sm text-muted transition-colors hover:text-ink data-[state=active]:border-accent data-[state=active]:font-medium data-[state=active]:text-ink"
          >
            {tab.label}
            {tab.badge != null && tab.badge !== 0 && (
              <span className="rounded bg-raised px-1.5 text-xs tabular-nums text-muted">{tab.badge}</span>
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
  <th className={cn('whitespace-nowrap px-4 py-2.5 text-xs font-medium text-muted', right ? 'text-right' : 'text-left')}>{children}</th>
)
export const Td = ({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) => (
  <td className={cn('px-4 py-2.5 align-top', right && 'text-right tabular-nums', className)}>{children}</td>
)
export const Table = ({ head, children }: { head: ReactNode; children: ReactNode }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="border-b">
        <tr>{head}</tr>
      </thead>
      <tbody className="divide-y">{children}</tbody>
    </table>
  </div>
)
