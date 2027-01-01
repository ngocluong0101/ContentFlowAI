/** Frame of a management center: choose the account once, then move between its tabs. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { PlugZap } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Button } from '@/components/ui/button'
import { Avatar, EmptyState, ErrorState, PageHeader, Panel, RowsSkeleton, StatusBadge, Tabs } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { useAccounts, useStored } from '@/hooks/data'
import { fromNow } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Account } from '@/types'
import type { PlatformId } from '@/types/centers'

export interface CenterTab {
  id: string
  label: string
  render: (account: Account) => ReactNode
}

/** `offline` holds tabs that also work before an account is connected. */
export function Center({ platform, title, tabs, offline }: { platform: PlatformId; title: string; tabs: CenterTab[]; offline?: Record<string, ReactNode> }) {
  const { tab } = useParams()
  const navigate = useNavigate()
  const accounts = useAccounts()
  const [chosen, setChosen] = useStored<number>(`center-${platform}`, 0)
  const mine = accounts.data?.items.filter((a) => a.platform === platform && a.status !== 'disconnected') ?? []
  const account = mine.find((a) => a.id === chosen) ?? mine.find((a) => a.is_default) ?? mine[0]
  if (!tabs.some((t) => t.id === tab)) return <Navigate to={`/${platform}/${tabs[0].id}`} replace />
  const youtube = platform === 'youtube'
  const connect = (
    <EmptyState icon={PlugZap} title={youtube ? 'Chưa kết nối kênh YouTube' : 'Chưa kết nối Page'} action={<Button asChild variant="primary"><Link to={`/accounts?connect=${youtube ? 'youtube' : '1'}`}>{youtube ? 'Kết nối YouTube' : 'Kết nối Page'}</Link></Button>}>
      {youtube ? 'Kết nối kênh để xem video, bình luận và số liệu của kênh.' : 'Kết nối Page để xem bài đăng, bình luận và số liệu của Page.'}
    </EmptyState>
  )
  return (
    <>
      <PageHeader title={title} />
      {/* The colour strip says which platform you act on. Everything else keeps the app's own colours. */}
      <div className="workspace-panel relative overflow-hidden rounded-xl border bg-panel shadow-card">
        <span aria-hidden className={cn('absolute inset-x-0 top-0 h-[3px]', youtube ? 'bg-youtube' : 'bg-facebook')} />
        {account && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-5 pb-4 pt-5">
            <span className="relative shrink-0">
              <Avatar name={account.name} src={account.avatar_url} className="h-12 w-12 text-section" />
              <PlatformIcon platform={platform} className="absolute -bottom-0.5 -right-0.5 h-[18px] w-[18px] ring-2 ring-panel" />
            </span>
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-section font-semibold tracking-[-0.015em]">{account.name}</p>
              <p className="truncate text-support text-muted">{account.handle || (youtube ? 'Kênh YouTube' : 'Facebook Page')}{account.token_checked_at && `, kiểm tra ${fromNow(account.token_checked_at)}`}</p>
            </div>
            <StatusBadge status={account.status} />
            <Select aria-label={youtube ? 'Kênh đang xem' : 'Page đang xem'} className="w-full sm:w-60" value={account.id} onChange={(e) => setChosen(Number(e.target.value))} options={mine.map((a): [number, string] => [a.id, a.name])} />
          </div>
        )}
        <div className={cn(!account && 'pt-[3px]')}><Tabs value={tab!} onChange={(next) => void navigate(`/${platform}/${next}`)} tabs={tabs.map((t) => ({ id: t.id, label: t.label, content: null }))} className="-mb-px" /></div>
      </div>
      <div className="space-y-5 pt-5">
        {accounts.error ? <Panel><ErrorState error={accounts.error} onRetry={() => void accounts.refetch()} /></Panel>
          : !accounts.data ? <RowsSkeleton />
          : account ? <div key={`${account.id}-${tab}`} className="space-y-5">{tabs.find((t) => t.id === tab)!.render(account)}</div>
          : offline?.[tab!] ?? <Panel>{connect}</Panel>}
      </div>
    </>
  )
}
