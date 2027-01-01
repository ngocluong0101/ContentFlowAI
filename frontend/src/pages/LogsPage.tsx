/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ScrollText } from 'lucide-react'
import { useState } from 'react'
import { Badge, EmptyState, ErrorState, PageHeader, Pager, Panel, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { Button } from '@/components/ui/button'
import { Chip, SearchInput } from '@/components/ui/form'
import { useDebounced, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { LogItem, Paged } from '@/types'

export default function LogsPage() {
  const [search, setSearch] = useState('')
  const [level, setLevel] = useState('')
  const [page, setPage] = useState(1)
  const term = useDebounced(search)
  const { at } = useZone()
  const query = useQuery({
    queryKey: ['logs', term, level, page],
    queryFn: () => api.get<Paged<LogItem>>('/logs', { search: term, level, page }),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  })
  return (
    <>
      <PageHeader title="Nhật ký hệ thống" note="Token và khóa bí mật luôn được che trước khi ghi." />
      <div className="filter-bar" role="group" aria-label="Lọc nhật ký">
        <SearchInput label="Tìm trong nhật ký" value={search} onChange={(v) => (setSearch(v), setPage(1))} className="w-full sm:w-72" />
        {[
          ['', 'Mọi mức độ'],
          ['info', 'Thông tin'],
          ['warning', 'Cảnh báo'],
          ['error', 'Lỗi'],
        ].map(([value, label]) => (
          <Chip key={value} on={level === value} onClick={() => (setLevel(value), setPage(1))}>{label}</Chip>
        ))}
      </div>
      <Panel flush>
        {query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <RowsSkeleton />
        ) : query.data.items.length ? (
          <ul className="divide-y">
            {query.data.items.map((log) => (
              <li key={log.id} className={cn('grid grid-cols-[auto_1fr] items-start gap-x-4 gap-y-2 border-l-[3px] border-l-transparent px-4 py-3 transition-colors hover:bg-raised/40 sm:grid-cols-[6.5rem_8.5rem_minmax(0,1fr)_auto]', log.level === 'error' && 'border-l-bad bg-bad/5', log.level === 'warning' && 'border-l-warn')}>
                <StatusBadge status={log.level} className="justify-self-start" />
                <span className="text-support tabular-nums text-muted">{at(log.created_at)}</span>
                <div className="col-span-full min-w-0 sm:col-auto">
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{log.message}</p>
                  {Object.keys(log.details).length > 0 && (
                    <details className="mt-1 text-xs text-muted">
                      <summary className="w-fit cursor-pointer rounded hover:text-ink">Chi tiết</summary>
                      <pre className="mt-2 max-h-72 overflow-auto rounded-lg border bg-canvas p-3">{JSON.stringify(log.details, null, 2)}</pre>
                    </details>
                  )}
                </div>
                <Badge className="hidden sm:inline-flex">{log.source}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={ScrollText} title={term || level ? 'Không có nhật ký phù hợp' : 'Chưa có nhật ký'}
            action={(term || level) && <Button onClick={() => { setSearch(''); setLevel(''); setPage(1) }}>Xóa bộ lọc</Button>} />
        )}
        {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
      </Panel>
    </>
  )
}
