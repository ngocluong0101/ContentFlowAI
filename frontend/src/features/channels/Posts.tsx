/** Every post of a Page or channel, wherever it was made. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Captions, Clapperboard, ExternalLink, FileVideo, Image, ListPlus, Megaphone, MessagesSquare, MoreHorizontal, RefreshCw, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Notice, Pager, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { SearchInput, Select } from '@/components/ui/form'
import { ActionMenu, Dialog } from '@/components/ui/overlay'
import { AddToPlaylist } from '@/features/channels/Playlists'
import { useAction, useDebounced, useSettings, useZone } from '@/hooks/data'
import { api, withQuery } from '@/lib/api'
import { formatDuration, formatNumber } from '@/lib/format'
import { PRIVACY } from '@/lib/labels'
import type { Account, Paged } from '@/types'
import type { ChannelPost } from '@/types/centers'

const ORIGIN = { app: ['Đăng bằng ứng dụng', 'accent'], manual: ['Tự ghi nhận', 'neutral'], platform: ['Có sẵn trên nền tảng', 'info'] } as const
const STATS: [string, string][] = [['views', 'lượt xem'], ['reactions', 'lượt thích'], ['comments', 'bình luận']]

interface Batch { updated: number; total: number; errors: string[]; next_id: number | null }

/** Only posts without numbers from the last day, one batch after another. */
async function refreshOld(platform: string): Promise<Batch> {
  const all: Batch = { updated: 0, total: 0, errors: [], next_id: null }
  do {
    const part = await api.post<Batch>(withQuery('/analytics/sync', { platform, stale_hours: 24, before_id: all.next_id }))
    all.updated += part.updated
    all.total += part.total
    all.errors = [...new Set([...all.errors, ...part.errors])].slice(0, 5)
    all.next_id = part.next_id
  } while (all.next_id !== null)
  return all
}

export function Posts({ account }: { account: Account }) {
  const { at } = useZone()
  const navigate = useNavigate()
  const youtube = account.platform === 'youtube'
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const [origin, setOrigin] = useState('')
  const [campaign, setCampaign] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [more, setMore] = useState('')
  const [linking, setLinking] = useState<ChannelPost | null>(null)
  const [adding, setAdding] = useState<ChannelPost | null>(null)
  const term = useDebounced(search)
  const query = useQuery({
    queryKey: ['channel-posts', account.id, origin, campaign, term, page],
    queryFn: () => api.get<Paged<ChannelPost>>('/channels/posts', { platform: account.platform, account_id: account.id, origin, campaign_id: campaign, search: term, page }),
    placeholderData: keepPreviousData,
  })
  const sync = useAction((cursor: string) => api.post<{ saved: number; next: string }>(withQuery(`/channels/${account.id}/posts/sync`, { cursor })), {
    success: (r) => `Đã đọc thông tin của ${r.saved} bài.`,
    refresh: ['channel-posts'],
    onDone: (r) => setMore(r.next),
  })
  const numbers = useAction(() => refreshOld(account.platform), {
    success: (r) => (r.total ? `Đã cập nhật số liệu của ${r.updated}/${r.total} bài.` : 'Mọi bài đều đã có số liệu trong 24 giờ qua.'),
    refresh: ['channel-posts', 'analytics'],
  })
  const reset = <T,>(set: (v: T) => void) => (value: T) => (set(value), setPage(1))
  const items = query.data?.items
  const filtered = Boolean(origin || campaign || term)
  return (
    <>
      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b p-4">
          <SearchInput label="Tìm bài đăng" className="w-full sm:w-60" value={search} onChange={reset(setSearch)} />
          <Select aria-label="Nguồn bài đăng" className="w-52" value={origin} onChange={(e) => reset(setOrigin)(e.target.value)} options={[['', 'Mọi nguồn'], ...Object.entries(ORIGIN).map(([id, [label]]): [string, string] => [id, label])]} />
          {campaigns.length > 0 && <Select aria-label="Chiến dịch" className="w-48" value={campaign} onChange={(e) => reset(setCampaign)(e.target.value)} options={[['', 'Mọi chiến dịch'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} />}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="ghost" icon={TrendingUp} loading={numbers.isPending} onClick={() => numbers.mutate(undefined)}>Cập nhật số liệu cũ</Button>
            <Button icon={RefreshCw} loading={sync.isPending} onClick={() => sync.mutate('')}>{youtube ? 'Đọc từ YouTube' : 'Đọc từ Facebook'}</Button>
          </div>
        </div>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !items ? <RowsSkeleton /> : !items.length ? (
          <EmptyState icon={FileVideo} title={filtered ? 'Không có bài nào khớp' : 'Chưa có bài nào'}>{!filtered && `Bài đăng bằng ứng dụng hiện ở đây ngay. Bấm ${youtube ? '“Đọc từ YouTube”' : '“Đọc từ Facebook”'} để lấy thông tin bài đã có sẵn.`}</EmptyState>
        ) : (
          <Table head={<><Th>Bài đăng</Th><Th>Nguồn</Th><Th>Số liệu</Th><Th right>Ngày đăng</Th><Th /></>}>
            {items.map((post) => {
              const shown = STATS.filter(([id]) => post.metrics[id] != null)
              return (
                <tr key={post.key}>
                  <Td className="min-w-64">
                    <div className="flex items-center gap-3">
                      <Cover post={post} />
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{post.title || 'Chưa có tiêu đề'}</p>
                        <p className="mt-0.5 text-xs text-muted">{[post.duration && formatDuration(post.duration), post.privacy === 'scheduled' ? 'Đã hẹn giờ' : youtube && PRIVACY[post.privacy]?.label, campaigns.find((c) => c.id === post.campaign_id)?.name].filter(Boolean).join(', ')}</p>
                      </div>
                    </div>
                  </Td>
                  <Td><Badge tone={ORIGIN[post.origin][1]}>{ORIGIN[post.origin][0]}</Badge></Td>
                  <Td className="whitespace-nowrap text-support">{shown.length ? <><span className="tabular-nums">{shown.map(([id, label]) => `${formatNumber(post.metrics[id])} ${label}`).join(', ')}</span><span className="block text-xs text-muted">lúc {at(post.metrics_at)}</span></> : <span className="text-muted">{post.origin === 'platform' ? 'Xem ở trang số liệu' : 'Chưa có'}</span>}</Td>
                  <Td right className="whitespace-nowrap text-muted">{at(post.published_at)}</Td>
                  <Td className="py-1.5">
                    <ActionMenu
                      trigger={<IconButton label={`Thao tác với ${post.title || 'bài đăng'}`} icon={MoreHorizontal} />}
                      items={[
                        Boolean(post.permalink) && { label: youtube ? 'Mở trên YouTube' : 'Mở trên Facebook', icon: ExternalLink, onSelect: () => window.open(post.permalink, '_blank', 'noreferrer') },
                        youtube && { label: 'Mở YouTube Studio', icon: ExternalLink, onSelect: () => window.open(`https://studio.youtube.com/video/${post.remote_id}/edit`, '_blank', 'noreferrer') },
                        post.video_id !== null && { label: 'Mở trong Studio', icon: Clapperboard, onSelect: () => void navigate(`/studio/${post.video_id}`) },
                        { label: 'Xem bình luận', icon: MessagesSquare, onSelect: () => void navigate(`/${account.platform}/comments?post=${post.remote_id}`) },
                        youtube && { label: 'Thêm vào playlist', icon: ListPlus, onSelect: () => setAdding(post) },
                        youtube && { label: 'Tải phụ đề lên', icon: Captions, onSelect: () => void navigate(`/youtube/captions?post=${post.remote_id}`) },
                        youtube && { label: 'Đặt thumbnail', icon: Image, onSelect: () => void navigate(`/youtube/thumbnail?post=${post.remote_id}`) },
                        post.post_id !== null && campaigns.length > 0 && { label: 'Gắn vào chiến dịch', icon: Megaphone, onSelect: () => setLinking(post) },
                      ]}
                    />
                  </Td>
                </tr>
              )
            })}
          </Table>
        )}
        {query.data && <Pager page={page} pageSize={query.data.page_size} total={query.data.total} onChange={setPage} />}
        {more && <div className="flex justify-center border-t p-3"><Button size="sm" variant="ghost" loading={sync.isPending} onClick={() => sync.mutate(more)}>Đọc tiếp các bài cũ hơn</Button></div>}
      </Panel>
      {youtube
        ? <p className="text-support text-muted">Nguồn: YouTube Data API. Thông tin đọc từ YouTube tự xóa sau 30 ngày nếu không đọc lại.</p>
        : <Notice>Meta không trả về Reels đăng ngoài ứng dụng trong danh sách bài của Page. Ghi nhận các Reels đó bằng tay ở Lịch sử đăng bài.</Notice>}
      {linking && <LinkCampaign post={linking} onClose={() => setLinking(null)} />}
      {adding && <AddToPlaylist account={account} post={adding} onClose={() => setAdding(null)} />}
    </>
  )
}

function Cover({ post }: { post: ChannelPost }) {
  const [broken, setBroken] = useState(false)
  const src = post.video_id ? `/api/videos/${post.video_id}/thumbnail` : post.thumbnail_url
  return <span className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-raised">{src && !broken ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : <FileVideo size={18} className="text-muted" />}</span>
}

function LinkCampaign({ post, onClose }: { post: ChannelPost; onClose: () => void }) {
  const campaigns = useSettings().data?.values.affiliate_campaigns ?? []
  const [value, setValue] = useState(post.campaign_id)
  const save = useAction(() => api.patch(`/channels/posts/${post.post_id}`, { campaign_id: value }), { success: 'Đã lưu.', refresh: ['channel-posts', 'campaign'], onDone: onClose })
  return (
    <Dialog open onClose={onClose} size="sm" title="Gắn vào chiến dịch" description={post.title} footer={<Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <Select aria-label="Chiến dịch" value={value} onChange={(e) => setValue(e.target.value)} options={[['', 'Không thuộc chiến dịch nào'], ...campaigns.map((c): [string, string] => [c.id, c.name])]} />
    </Dialog>
  )
}

/** A choice of synced or published posts, for the tools that work on one YouTube video. */
export function PostSelect({ account, value, onChange, label = 'Video trên kênh', none }: { account: Account; value: string; onChange: (id: string, post?: ChannelPost) => void; label?: string; none: string }) {
  const posts = useChannelPosts(account)
  return <Select aria-label={label} className="w-full" value={value} onChange={(e) => onChange(e.target.value, posts.find((p) => p.remote_id === e.target.value))} options={[['', none], ...posts.map((p): [string, string] => [p.remote_id, p.title || p.remote_id]), ...(value && !posts.some((p) => p.remote_id === value) ? [[value, value] as [string, string]] : [])]} />
}
export const useChannelPosts = (account: Account) => (useQuery({ queryKey: ['channel-posts', account.id, 'picker'], queryFn: () => api.get<Paged<ChannelPost>>('/channels/posts', { platform: account.platform, account_id: account.id, page_size: 100 }) }).data?.items ?? []).filter((p) => p.remote_id)
