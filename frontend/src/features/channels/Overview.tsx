/** One Page or channel: what it may do, what is attached to it, and what was sent. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CircleCheck, CircleHelp, Hand, KeyRound, Settings2, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Button } from '@/components/ui/button'
import { Avatar, Badge, Notice, Panel, RowsSkeleton, StatusBadge, Table, Td, Th } from '@/components/ui/display'
import { ActionLog } from '@/features/channels/useWrite'
import { useSettings, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import type { Tone } from '@/lib/labels'
import type { Account, BrandKit, Job, Paged } from '@/types'
import type { Capability, Playlist } from '@/types/centers'

const STATES: Record<Capability['state'], [string, Tone, LucideIcon]> = {
  supported: ['Dùng được', 'good', CircleCheck],
  permission: ['Cần thêm quyền', 'warn', KeyRound],
  manual: ['Làm tay', 'neutral', Hand],
  unsupported: ['Không hỗ trợ', 'neutral', Hand],
  unknown: ['Chưa xác minh', 'info', CircleHelp],
}

export const useCapabilities = (id: number) => useQuery({ queryKey: ['capabilities', id], queryFn: () => api.get<Record<string, Capability>>(`/channels/${id}/capabilities`) }).data

export function Overview({ account }: { account: Account }) {
  const { at } = useZone()
  const youtube = account.platform === 'youtube'
  const abilities = useCapabilities(account.id)
  const kits = useQuery({ queryKey: ['brand-kits'], queryFn: () => api.get<BrandKit[]>('/brand-kits') }).data
  const kit = kits?.find((k) => k.account_ids.includes(account.id))
  const waiting = useQuery({ queryKey: ['jobs', 'account', account.id], queryFn: () => api.get<Paged<Job>>('/jobs', { account_id: account.id, status: 'scheduled,remote_scheduled', page_size: 5 }) }).data
  const campaigns = useSettings().data?.values.affiliate_campaigns.filter((c) => c.account_ids.includes(account.id)) ?? []
  const playlistId = account.preferences.default_playlist_id
  const playlists = useQuery({ queryKey: ['playlists', account.id], queryFn: () => api.get<Playlist[]>(`/channels/${account.id}/playlists`), enabled: youtube && Boolean(playlistId), staleTime: 300_000 }).data
  const facts: [string, React.ReactNode][] = [
    [youtube ? 'Mã kênh' : 'Page ID', <span className="break-all font-mono text-xs">{account.external_id}</span>],
    ['Kiểm tra lần cuối', account.token_checked_at ? at(account.token_checked_at) : 'Chưa kiểm tra'],
    [youtube ? 'Gia hạn quyền' : 'Hạn của token', youtube ? 'Tự động' : account.token_expires_at ? at(account.token_expires_at) : 'Facebook không ghi'],
    ['Brand Kit', kit ? kit.name : <Link to="/settings#brand" className="text-accent-soft hover:underline">Chưa gắn</Link>],
    ['Chiến dịch', campaigns.map((c) => c.name).join(', ') || 'Chưa có'],
    ...(youtube ? [['Playlist mặc định', playlistId ? playlists?.find((p) => p.id === playlistId)?.title ?? playlistId : 'Chưa chọn'] as [string, React.ReactNode]] : [['Phong cách caption', account.preferences.caption_style || 'Chưa đặt'] as [string, React.ReactNode]]),
  ]
  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Panel>
          <div className="flex items-center gap-3.5">
            <Avatar name={account.name} src={account.avatar_url} className="h-14 w-14 text-section" />
            <div className="min-w-0 flex-1"><h2 className="truncate text-section font-semibold">{account.name}</h2><p className="flex items-center gap-1.5 text-support text-muted"><PlatformIcon platform={account.platform} /> {account.handle || (youtube ? 'Kênh YouTube' : 'Facebook Page')}</p></div>
            <StatusBadge status={account.status} />
          </div>
          <dl className="mt-5 space-y-2.5 text-support">{facts.map(([name, value]) => <div key={name} className="flex justify-between gap-4"><dt className="shrink-0 text-muted">{name}</dt><dd className="min-w-0 text-right [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
          {account.page_context && <p className="mt-4 line-clamp-6 whitespace-pre-wrap border-t pt-4 text-support text-muted">{account.page_context}</p>}
          <div className="mt-5 flex flex-wrap gap-2"><Button asChild size="sm"><Link to={`/accounts?edit=${account.id}`}><Settings2 size={14} /> Thiết lập</Link></Button><Button asChild size="sm" variant="ghost"><Link to={`/accounts?connect=${youtube ? 'youtube' : '1'}`}><KeyRound size={14} /> {youtube ? 'Cấp thêm quyền' : 'Đổi token'}</Link></Button></div>
        </Panel>
        <Panel title="Dùng được gì với tài khoản này" flush>
          {!abilities ? <RowsSkeleton rows={4} /> : (
            <Table head={<><Th>Chức năng</Th><Th>Trạng thái</Th></>}>
              {Object.entries(abilities).map(([id, a]) => {
                const [label, tone, icon] = STATES[a.state]
                return <tr key={id}><Td>{a.label}{a.note && <span className="mt-0.5 block text-xs text-muted">{a.note}</span>}</Td><Td><Badge tone={tone} icon={icon}>{label}</Badge></Td></tr>
              })}
            </Table>
          )}
        </Panel>
      </div>
      <Panel title="Bài sắp đăng" actions={<Button asChild size="sm" variant="ghost"><Link to="/calendar"><CalendarClock size={14} /> Mở lịch</Link></Button>}>
        {!waiting ? <RowsSkeleton rows={2} /> : waiting.items.length ? <ul className="divide-y">{waiting.items.map((j) => <li key={j.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"><span className="min-w-0 flex-1 truncate font-medium">{j.title || 'Chưa có tiêu đề'}</span><span className="text-support tabular-nums text-muted">{at(j.scheduled_at)}</span><StatusBadge status={j.status} className="hidden sm:inline-flex" /></li>)}</ul> : <p className="text-muted">Chưa có bài nào được lên lịch cho tài khoản này.</p>}
      </Panel>
      {!youtube && <Notice title="Token của Page">Tạo hoặc gia hạn token theo docs/FACEBOOK_SETUP.md. Đọc bình luận cần pages_read_user_content, trả lời cần pages_manage_engagement, xem số liệu cần read_insights.</Notice>}
      <ActionLog accountId={account.id} />
    </>
  )
}
