/** One campaign on every platform. Commission comes only from imported reports with its links. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Bot, ExternalLink, Hand } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Badge, ErrorState, RowsSkeleton } from '@/components/ui/display'
import { Dialog } from '@/components/ui/overlay'
import { useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatMoney, formatNumber } from '@/lib/format'
import type { Campaign, RecordStatus } from '@/types'
import type { CampaignOverview } from '@/types/centers'

const FUNNELS: Record<string, string> = { facebook: 'Facebook Reels', youtube_shorts: 'YouTube Shorts', youtube_long: 'YouTube dài' }
const MONEY: [RecordStatus, string][] = [['pending', 'Chờ xác nhận'], ['completed', 'Đã xác nhận'], ['paid', 'Đã thanh toán'], ['cancelled', 'Đã hủy']]

const Part = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="border-t pt-5 first:border-0 first:pt-0"><h3 className="mb-3 font-semibold">{title}</h3>{children}</section>

export function CampaignDetail({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const { at } = useZone()
  const { data, error, refetch } = useQuery({ queryKey: ['campaign', campaign.id], queryFn: () => api.get<CampaignOverview>(`/affiliate/campaigns/${campaign.id}`) })
  const none = (text: string) => <p className="text-support text-muted">{text}</p>
  return (
    <Dialog open onClose={onClose} size="lg" title={campaign.name} description={[campaign.sub_id && `Sub ID ${campaign.sub_id}`, campaign.series && `loạt bài ${campaign.series}`].filter(Boolean).join(', ') || undefined}>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : !data ? <RowsSkeleton /> : (
        <div className="space-y-5">
          <Part title="Hoa hồng từ báo cáo đã nhập">
            {data.revenue.orders === null ? none('Chưa có báo cáo đơn hàng nào khớp với link của chiến dịch.') : (
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{MONEY.map(([id, label]) => <div key={id}><dt className="text-support text-muted">{label}</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatMoney(data.revenue.statuses[id].commission ?? 0, data.revenue.currency, data.revenue.decimals)}</dd><dd className="text-xs text-muted">{formatNumber(data.revenue.statuses[id].orders)} đơn</dd></div>)}</dl>
            )}
          </Part>
          <Part title={`Bài đã đăng (${data.posts.length})`}>
            {data.posts.length ? <ul className="divide-y">{data.posts.map((p) => <li key={`${p.platform}${p.key}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0"><PlatformIcon platform={p.platform} /><span className="min-w-40 flex-1 truncate">{p.title || 'Chưa có tiêu đề'}</span><span className="text-xs text-muted">{p.account_name}, {at(p.published_at)}</span>{p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" aria-label={`Mở ${p.title}`} className="text-accent-soft"><ExternalLink size={14} /></a>}</li>)}</ul> : none('Chưa có bài nào dùng link của chiến dịch. Gắn tracking link vào video trước khi đăng, hoặc gắn bài cũ ở mục Facebook, YouTube.')}
          </Part>
          <Part title={`Tracking link (${data.links.length})`}>
            {data.links.length ? <ul className="space-y-1.5 text-support">{data.links.map((l) => <li key={l.id} className="flex flex-wrap gap-x-3"><span className="font-mono text-xs leading-5">{l.sub_id || 'Chưa có Sub ID'}</span><span className="text-muted">{[l.account_name, l.video_name].filter(Boolean).join(', ') || 'Chưa gắn video'}</span></li>)}</ul> : none('Chưa có link nào thuộc chiến dịch.')} <Link to="/affiliate?tab=links" className="mt-2 inline-block text-support text-accent-soft hover:underline">Quản lý tracking link</Link>
          </Part>
          <Part title={`Ý tưởng (${data.ideas.length})`}>{data.ideas.length ? <ul className="space-y-1 text-support">{data.ideas.map((i) => <li key={i.id}>{i.title}</li>)}</ul> : none('Chưa có ý tưởng nào thuộc chiến dịch.')}</Part>
          <Part title="Đặt link và khai báo">
            <div className="grid gap-5 sm:grid-cols-2">{Object.entries(data.funnel).map(([id, steps]) => <div key={id}><h4 className="mb-2 text-support font-medium">{FUNNELS[id]}</h4><ul className="space-y-2.5">{steps.map((s) => <li key={s.label} className="text-support"><span className="flex flex-wrap items-center gap-2">{s.label}<Badge tone={s.kind === 'auto' ? 'good' : 'neutral'} icon={s.kind === 'auto' ? Bot : Hand}>{s.kind === 'auto' ? 'Ứng dụng làm' : 'Bạn làm tay'}</Badge></span><span className="text-xs text-muted">{s.note}</span></li>)}</ul></div>)}</div>
          </Part>
        </div>
      )}
    </Dialog>
  )
}
