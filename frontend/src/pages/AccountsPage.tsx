/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Ban, Check, ExternalLink, KeyRound, Minus, PlugZap, RefreshCw, Settings2, ShieldQuestion, Unplug } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Button } from '@/components/ui/button'
import { Avatar, Badge, EmptyState, ErrorState, Notice, PageHeader, Panel, Skeleton, StatusBadge, Table, Td, Th } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { QuotaPanel, YouTubeConnectDialog } from '@/features/accounts/YouTubeConnect'
import { CATEGORIES, LANGUAGES } from '@/features/publishing/Targets'
import { useAccounts, useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { PRIVACY } from '@/lib/labels'
import { cn, splitList } from '@/lib/utils'
import type { Account, Platform } from '@/types'
import type { Playlist } from '@/types/centers'

const REFRESH = ['accounts', 'health', 'dashboard']
const GRID = 'grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))]'

export default function AccountsPage() {
  const { data, error, refetch } = useAccounts()
  const platforms = useQuery({ queryKey: ['platforms'], queryFn: () => api.get<Platform[]>('/platforms'), staleTime: Infinity }).data
  const [params, setParams] = useSearchParams()
  const connecting = params.get('connect')
  const setConnecting = (platform: '1' | 'youtube' | null) => setParams(platform ? { connect: platform } : {}, { replace: true })
  const [again, setAgain] = useState<Account | undefined>()
  const [opened, setEditing] = useState<Account | null>(null)
  const editing = opened ?? data?.items.find((a) => a.id === Number(params.get('edit'))) ?? null
  const confirm = useConfirm()
  const test = useAction((id: number) => api.post<Account>(`/accounts/${id}/test`), {
    success: (a) => (a.status === 'connected' && !a.missing_permissions.length ? 'Kết nối hoạt động tốt.' : undefined),
    refresh: REFRESH,
  })
  const disconnect = useAction((id: number) => api.post<Account>(`/accounts/${id}/disconnect`), { success: (a) => (a.last_error ? undefined : 'Đã ngắt kết nối và xóa quyền trên máy.'), refresh: REFRESH })
  const optional = data ? [data.insight_permission, data.comment_permission] : []
  const purpose: Record<string, string> = data ? { [data.insight_permission]: 'xem số liệu', [data.comment_permission]: 'bình luận Affiliate' } : {}
  return (
    <>
      <PageHeader title="Tài khoản kết nối" note="Ứng dụng chỉ dùng API chính thức. Không dùng mật khẩu hay cookie." actions={data?.items.length ? <><Button icon={PlugZap} onClick={() => setConnecting('youtube')}>Kết nối YouTube</Button><Button variant="primary" icon={PlugZap} onClick={() => setConnecting('1')}>Kết nối Page</Button></> : undefined} />
      <section aria-label="Tài khoản">
        {error ? (
          <Panel><ErrorState error={error} onRetry={() => void refetch()} /></Panel>
        ) : !data ? (
          <div className={GRID}><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>
        ) : data.items.length ? (
          <ul className={GRID}>
            {data.items.map((account) => (
              <AccountCard
                key={account.id}
                account={account}
                permissions={account.platform === 'youtube' ? SCOPES : [...data.required_permissions.map((name): Permission => [name, name, 'đăng bài']), ...Object.entries(purpose).map(([name, use]): Permission => [name, name, use]), ['pages_read_user_content', 'pages_read_user_content', 'đọc bình luận']]}
                testing={test.isPending && test.variables === account.id}
                onTest={() => test.mutate(account.id)}
                onEdit={() => setEditing(account)}
                onConnect={() => (setAgain(account.platform === 'youtube' ? account : undefined), setConnecting(account.platform === 'youtube' ? 'youtube' : '1'))}
                onDisconnect={() => void confirm({ title: `Ngắt kết nối “${account.name}”?`, body: account.platform === 'youtube' ? 'Ứng dụng báo Google thu hồi quyền, xóa quyền và số liệu YouTube trên máy. Video và lịch đã có trên YouTube không thay đổi. Kênh khác dùng chung tài khoản Google có thể phải kết nối lại.' : 'Token trên máy bị xóa. Bài đang lên lịch cho Page này sẽ không được đăng. Lịch sử vẫn được giữ.', action: 'Ngắt kết nối', danger: true }).then((ok) => ok && disconnect.mutate(account.id))}
              />
            ))}
          </ul>
        ) : (
          <Panel><EmptyState icon={KeyRound} title="Chưa kết nối tài khoản nào" action={<div className="flex flex-wrap justify-center gap-2"><Button variant="primary" icon={PlugZap} onClick={() => setConnecting('1')}>Kết nối Page</Button><Button icon={PlugZap} onClick={() => setConnecting('youtube')}>Kết nối YouTube</Button></div>}>Facebook cần Page Access Token, YouTube cần OAuth client của Google. Hướng dẫn nằm trong <code className="font-sans font-medium text-ink">docs/FACEBOOK_SETUP.md</code> và <code className="font-sans font-medium text-ink">docs/YOUTUBE_SETUP.md</code>.</EmptyState></Panel>
        )}
      </section>
      {data?.items.some((a) => a.platform === 'youtube' && a.status !== 'disconnected') && <div className="mt-5"><QuotaPanel /></div>}
      {platforms && <div className="mt-8"><Capabilities platforms={platforms} /></div>}
      <section className="mt-8">
        <h2 className="mb-3 text-section font-semibold">Nền tảng khác</h2>
        <ul className={GRID}>
          {platforms?.filter((p) => !p.available).map((p) => (
            <li key={p.id} className="flex flex-col rounded-xl border border-dashed border-line-strong p-5">
              <p className="flex items-center gap-2.5"><PlatformIcon platform={p.id} className="h-7 w-7 rounded-lg text-sm" /><span className="flex-1 text-base font-semibold">{p.name}</span><Badge icon={Ban}>Chưa hỗ trợ</Badge></p>
              <p className="mt-3 flex-1 text-support text-muted">{p.note}</p>
              {p.docs_url && <a href={p.docs_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 self-start text-support text-accent-soft hover:underline">Tài liệu chính thức <ExternalLink size={13} /></a>}
            </li>
          ))}
        </ul>
      </section>
      {connecting === 'youtube' && data && <YouTubeConnectDialog setup={data.youtube} account={again} onClose={() => (setAgain(undefined), setConnecting(null))} />}
      {connecting && connecting !== 'youtube' && <ConnectDialog required={data?.required_permissions ?? []} optional={optional} onClose={() => setConnecting(null)} />}
      {editing && <AccountDialog account={editing} onClose={() => (setEditing(null), params.has('edit') && setParams({}, { replace: true }))} />}
    </>
  )
}

/** [value from the platform, name shown, what it is for] */
type Permission = [string, string, string]
const GOOGLE = 'https://www.googleapis.com/auth/'
const SCOPES: Permission[] = [
  [`${GOOGLE}youtube.upload`, 'youtube.upload', 'tải video lên'],
  [`${GOOGLE}youtube.readonly`, 'youtube.readonly', 'xem trạng thái và số liệu'],
  [`${GOOGLE}youtube`, 'youtube', 'đổi lịch và quản lý playlist'],
  [`${GOOGLE}youtube.force-ssl`, 'youtube.force-ssl', 'bình luận và phụ đề'],
  [`${GOOGLE}yt-analytics.readonly`, 'yt-analytics.readonly', 'YouTube Analytics'],
  [`${GOOGLE}yt-analytics-monetary.readonly`, 'yt-analytics-monetary.readonly', 'doanh thu quảng cáo'],
]

const CAPABILITIES: [string, string][] = [['oauth', 'Đăng nhập OAuth'], ['validation', 'Kiểm tra video trước khi gửi'], ['resumable_upload', 'Tải tiếp khi mất mạng'], ['native_schedule', 'Nền tảng tự đăng đúng giờ'], ['local_schedule', 'Máy này đăng đúng giờ'], ['analytics', 'Lấy số liệu'], ['comment', 'Bình luận Affiliate'], ['affiliate_link', 'Link bấm được trong bài'], ['manual_export', 'Xuất gói để đăng tay']]
const ANSWERS = { yes: ['Có', 'text-good'], optional: ['Cần thêm quyền', 'text-ink'], manual: ['Làm tay', 'text-warn'], no: ['Không', 'text-muted'] } as const

function Capabilities({ platforms }: { platforms: Platform[] }) {
  return (
    <Panel title="Mỗi nền tảng làm được gì" flush>
      <Table head={<><Th>Chức năng</Th>{platforms.map((p) => <Th key={p.id}>{p.name}</Th>)}</>}>
        {CAPABILITIES.map(([id, label]) => (
          <tr key={id}>
            <Td className="whitespace-nowrap">{label}</Td>
            {platforms.map((p) => <Td key={p.id} className={cn('whitespace-nowrap', ANSWERS[p.capabilities[id] ?? 'no'][1])}>{ANSWERS[p.capabilities[id] ?? 'no'][0]}</Td>)}
          </tr>
        ))}
      </Table>
    </Panel>
  )
}

function AccountCard(props: { account: Account; permissions: Permission[]; testing: boolean; onTest: () => void; onEdit: () => void; onConnect: () => void; onDisconnect: () => void }) {
  const { account } = props
  const { at } = useZone()
  const off = account.status === 'disconnected'
  const youtube = account.platform === 'youtube'
  return (
    <li className="workspace-panel relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-panel shadow-card">
      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-[3px]', off ? 'bg-line-strong' : youtube ? 'bg-youtube' : 'bg-facebook')} />
      <div className="flex items-start gap-3.5 p-5 pb-4">
        <span className="relative">
          <Avatar name={account.name} src={account.avatar_url} className="h-12 w-12 text-section" />
          <PlatformIcon platform={account.platform} className="absolute -bottom-0.5 -right-0.5 h-[18px] w-[18px] ring-2 ring-panel" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold" title={account.name}>{account.name}</h2>
          <p className="mt-0.5 truncate text-support tabular-nums text-muted">{youtube ? account.handle || account.external_id : `Page ID ${account.external_id}`}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5"><StatusBadge status={account.status} />{account.is_default && <Badge tone="accent">Mặc định</Badge>}</div>
      </div>
      <div className="flex-1 space-y-4 px-5 pb-5">
        {account.last_error && <Notice tone="bad">{account.last_error}</Notice>}
        {account.missing_permissions.length > 0 && <Notice tone="warn" title="Thiếu quyền để đăng bài">{account.missing_permissions.map((p) => p.replace(GOOGLE, '')).join(', ')}</Notice>}
        {!off && (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-support">
              <dt className="text-muted">Kiểm tra lần cuối</dt><dd className="text-right tabular-nums">{account.token_checked_at ? at(account.token_checked_at) : 'Chưa kiểm tra'}</dd>
              {youtube ? (
                <><dt className="text-muted">Mã kênh</dt><dd className="min-w-0 truncate text-right font-mono text-xs leading-5" title={account.external_id}>{account.external_id}</dd><dt className="text-muted">Gia hạn quyền</dt><dd className="text-right">Tự động</dd></>
              ) : (
                <><dt className="text-muted">Token</dt><dd className="text-right font-mono text-xs leading-5">{account.token_hint}</dd><dt className="text-muted">Hạn dùng</dt><dd className="text-right tabular-nums">{account.token_expires_at ? at(account.token_expires_at) : 'Facebook không ghi'}</dd></>
              )}
            </dl>
            {account.permissions === null ? (
              <p className="flex items-center gap-1.5 text-support text-muted"><ShieldQuestion size={14} /> Chưa đọc được danh sách quyền của token.</p>
            ) : (
              <ul className="space-y-1.5 border-t pt-4" aria-label="Quyền truy cập">
                {props.permissions.map(([value, name, use]) => {
                  const ok = account.permissions!.includes(value)
                  return (
                    <li key={value} className="flex items-center gap-2 text-support">
                      {ok ? <Check size={14} className="shrink-0 text-good" aria-label="Đã có" /> : <Minus size={14} className="shrink-0 text-warn" aria-label="Chưa có" />}
                      <span className="min-w-0 truncate" title={name}>{name}</span>
                      <span className="ml-auto whitespace-nowrap text-xs text-muted">{ok ? `để ${use}` : `cần để ${use}`}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
        {off && <p className="text-support text-muted">Quyền truy cập đã được xóa khỏi máy. Kết nối lại để đăng bài.</p>}
      </div>
      <div className="flex flex-wrap gap-1 border-t p-2">
        {off ? <Button size="sm" variant="ghost" icon={PlugZap} onClick={props.onConnect}>Kết nối lại</Button> : (
          <>
            <Button size="sm" variant="ghost" icon={RefreshCw} loading={props.testing} onClick={props.onTest}>Kiểm tra</Button>
            <Button size="sm" variant="ghost" icon={Settings2} onClick={props.onEdit}>Thiết lập</Button>
            {youtube && <Button size="sm" variant="ghost" icon={PlugZap} onClick={props.onConnect}>Kết nối lại</Button>}
            <Button size="sm" variant="ghost" className="ml-auto text-bad hover:bg-bad/10 hover:text-bad" icon={Unplug} onClick={props.onDisconnect}>Ngắt kết nối</Button>
          </>
        )}
      </div>
    </li>
  )
}

interface Found { id: string; name: string; tasks: string[]; has_token: boolean }

function ConnectDialog({ required, optional, onClose }: { required: string[]; optional: string[]; onClose: () => void }) {
  const [token, setToken] = useState('')
  const [type, setType] = useState<'page' | 'user'>('page')
  const [found, setFound] = useState<Found[] | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const discover = useAction(() => api.post<Found[]>('/accounts/facebook/discover', { token }), { onDone: (pages) => (setFound(pages), setChosen(pages.filter((p) => p.has_token).map((p) => p.id))) })
  const connect = useAction(() => api.post<Account[]>('/accounts/facebook/connect', { token, token_type: type, page_ids: type === 'user' ? chosen : [] }), {
    success: (list) => `Đã kết nối ${list.map((a) => a.name).join(', ')}.`,
    refresh: REFRESH,
    onDone: onClose,
  })
  const picking = type === 'user' && found === null
  return (
    <Dialog
      open
      onClose={onClose}
      title="Kết nối Facebook Page"
      footer={
        <Button variant="primary" loading={connect.isPending || discover.isPending} disabled={token.trim().length < 20 || (type === 'user' && found !== null && !chosen.length)} onClick={() => (picking ? discover : connect).mutate(undefined)}>
          {picking ? 'Tìm Page' : 'Kết nối'}
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Loại token"><Select value={type} onChange={(e) => (setType(e.target.value as 'page' | 'user'), setFound(null))} options={[['page', 'Page Access Token'], ['user', 'User Access Token, chọn Page sau']]} /></Field>
        <Field label="Access Token" hint="Được gửi thẳng tới Graph API để kiểm tra rồi cất trong kho bí mật của hệ điều hành hoặc tệp mã hóa. Không hiện lại đầy đủ.">
          <Input type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => (setToken(e.target.value), setFound(null))} />
        </Field>
        {found && (found.length ? (
          <div className="space-y-2">{found.map((p) => <Checkbox key={p.id} label={p.name} hint={p.has_token ? undefined : 'Facebook không cấp token cho Page này'} disabled={!p.has_token} checked={chosen.includes(p.id)} onChange={(on) => setChosen(on ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))} />)}</div>
        ) : <Notice tone="warn">Token không thấy Page nào. Kiểm tra quyền pages_show_list và Page đã chọn khi cấp quyền.</Notice>)}
        <Notice title="Quyền cần có">{required.join(', ')}. Tùy chọn: {optional.join(' (số liệu), ')} (bình luận Affiliate và trả lời bình luận), pages_read_user_content (đọc bình luận).</Notice>
        <Notice title="Ứng dụng Meta cần ở chế độ Live">Bài đăng khi ứng dụng còn ở chế độ Development chỉ người có vai trò trong ứng dụng nhìn thấy.</Notice>
      </div>
    </Dialog>
  )
}

function AccountDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const [context, setContext] = useState(account.page_context)
  const [hashtags, setHashtags] = useState(account.preferences.default_hashtags.join(' '))
  const [cta, setCta] = useState(account.preferences.default_cta)
  const [style, setStyle] = useState(account.preferences.caption_style)
  const [playlist, setPlaylist] = useState(account.preferences.default_playlist_id)
  const [defaults, setDefaults] = useState(account.preferences.youtube)
  const playlists = useQuery({ queryKey: ['playlists', account.id], queryFn: () => api.get<Playlist[]>(`/channels/${account.id}/playlists`), enabled: account.platform === 'youtube' && account.status === 'connected', staleTime: 60_000 }).data
  const [isDefault, setDefault] = useState(account.is_default)
  const save = useAction(() => api.patch(`/accounts/${account.id}`, { page_context: context, preferences: { default_hashtags: splitList(hashtags, /[\s,]+/), default_cta: cta, caption_style: style, default_playlist_id: playlist, youtube: defaults }, is_default: isDefault }), { success: 'Đã lưu.', refresh: ['accounts', 'render', 'ai-task-prompt'], onDone: onClose })
  return (
    <Dialog open onClose={onClose} title={account.name} footer={<Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="space-y-4">
        <Field label={account.platform === 'youtube' ? 'Ngữ cảnh của kênh' : 'Ngữ cảnh của Page'} hint="Chủ đề, đối tượng, giọng điệu. Được đưa vào prompt khi chọn tài khoản này."><Textarea rows={6} value={context} onChange={(e) => setContext(e.target.value)} /></Field>
        <Field label="Hashtag thường dùng" hint="AI dùng làm gợi ý, không tự chèn vào bài"><Input value={hashtags} onChange={(e) => setHashtags(e.target.value)} /></Field>
        <Field label="Kêu gọi hành động thường dùng" hint="AI dùng làm gợi ý, không tự chèn vào bài"><Input value={cta} onChange={(e) => setCta(e.target.value)} /></Field>
        <Field label="Phong cách caption" hint="Ví dụ: xưng mình, câu ngắn, ít emoji. AI làm theo khi viết cho tài khoản này"><Textarea rows={2} maxLength={2000} value={style} onChange={(e) => setStyle(e.target.value)} /></Field>
        {account.platform === 'youtube' && (
          <fieldset className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <legend className="sr-only">Mặc định cho bài YouTube mới</legend>
            <p className="font-semibold sm:col-span-2">Mặc định cho bài YouTube mới</p>
            <Field label="Hiển thị"><Select value={defaults.privacy} onChange={(e) => setDefaults({ ...defaults, privacy: e.target.value as typeof defaults.privacy })} options={Object.entries(PRIVACY).map(([id, p]): [string, string] => [id, p.label])} /></Field>
            <Field label="Danh mục"><Select value={defaults.category_id} onChange={(e) => setDefaults({ ...defaults, category_id: e.target.value })} options={CATEGORIES} /></Field>
            <Field label="Ngôn ngữ"><Select value={defaults.language} onChange={(e) => setDefaults({ ...defaults, language: e.target.value })} options={LANGUAGES} /></Field>
            <Field label="Playlist" hint="Được chọn sẵn khi thêm video vào playlist"><Select value={playlist} onChange={(e) => setPlaylist(e.target.value)} options={[['', 'Không chọn sẵn'], ...(playlists ?? []).map((p): [string, string] => [p.id, p.title]), ...(playlist && !playlists?.some((p) => p.id === playlist) ? [[playlist, 'Playlist đã lưu'] as [string, string]] : [])]} /></Field>
          </fieldset>
        )}
        <Checkbox label="Chọn sẵn tài khoản này cho video mới" checked={isDefault} onChange={setDefault} />
      </div>
    </Dialog>
  )
}
