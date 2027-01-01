/** Frame of a management center: choose the account once, then move between its tabs. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { PlugZap } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Panel, RowsSkeleton, Tabs } from '@/components/ui/display'
import { Select } from '@/components/ui/form'
import { useAccounts, useStored } from '@/hooks/data'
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
      <PageHeader
        title={title}
        actions={mine.length > 0 && <Select aria-label={youtube ? 'Kênh đang xem' : 'Page đang xem'} className="w-64" value={account?.id} onChange={(e) => setChosen(Number(e.target.value))} options={mine.map((a): [number, string] => [a.id, a.name])} />}
      />
      <div className="overflow-hidden rounded-t-xl border border-b-0 bg-panel">
        <Tabs value={tab!} onChange={(next) => void navigate(`/${platform}/${next}`)} tabs={tabs.map((t) => ({ id: t.id, label: t.label, content: null }))} />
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
