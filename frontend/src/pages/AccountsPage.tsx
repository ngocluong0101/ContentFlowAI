/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, KeyRound, PlugZap, Settings2, ShieldQuestion, Unplug } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, PageHeader, Panel, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { useAccounts, useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { splitList } from '@/lib/utils'
import type { Account, Platform } from '@/types'

const REFRESH = ['accounts', 'health', 'dashboard']

export default function AccountsPage() {
  const { data, error, refetch } = useAccounts()
  const { at } = useZone()
  const platforms = useQuery({ queryKey: ['platforms'], queryFn: () => api.get<Platform[]>('/platforms'), staleTime: Infinity }).data
  const [connecting, setConnecting] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const confirm = useConfirm()
  const test = useAction((id: number) => api.post<Account>(`/accounts/facebook/${id}/test`), {
    success: (a) => (a.status === 'connected' && !a.missing_permissions.length ? 'Kết nối hoạt động tốt.' : undefined),
    refresh: REFRESH,
  })
  const disconnect = useAction((id: number) => api.post(`/accounts/facebook/${id}/disconnect`), { success: 'Đã ngắt kết nối và xóa token trên máy.', refresh: REFRESH })
  const optional = data ? [data.insight_permission, data.comment_permission] : []
  const purpose: Record<string, string> = data ? { [data.insight_permission]: 'xem số liệu', [data.comment_permission]: 'bình luận Affiliate' } : {}
  return (
    <>
      <PageHeader title="Tài khoản kết nối" note="Ứng dụng chỉ dùng Graph API chính thức. Không dùng mật khẩu hay cookie." actions={<Button variant="primary" icon={PlugZap} onClick={() => setConnecting(true)}>Kết nối Page</Button>} />
      <div className="space-y-5">
        <Panel title="Facebook Page" flush>
          {error ? (
            <ErrorState error={error} onRetry={() => void refetch()} />
          ) : !data ? (
            <RowsSkeleton rows={2} />
          ) : data.items.length ? (
            <ul className="divide-y">
              {data.items.map((account) => (
                <li key={account.id} className="flex flex-wrap items-start gap-4 px-4 py-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-raised font-semibold" aria-hidden>{account.name.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="flex flex-wrap items-center gap-x-3"><span className="font-medium">{account.name}</span><StatusBadge status={account.status} />{account.is_default && <span className="text-xs text-muted">Mặc định</span>}</p>
                    {account.status !== 'disconnected' && (
                      <p className="text-xs text-muted">Token {account.token_hint}, {account.token_expires_at ? `hết hạn ${at(account.token_expires_at)}` : 'không ghi hạn dùng'}, kiểm tra lần cuối {at(account.token_checked_at)}</p>
                    )}
                    {account.last_error && <p className="text-xs text-bad">{account.last_error}</p>}
                    {account.missing_permissions.length > 0 && <Notice tone="warn" title="Thiếu quyền để đăng bài">{account.missing_permissions.join(', ')}</Notice>}
                    {account.status !== 'disconnected' && (account.permissions === null ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted"><ShieldQuestion size={13} /> Chưa đọc được danh sách quyền của token.</p>
                    ) : optional.filter((p) => !account.permissions!.includes(p)).map((p) => <p key={p} className="text-xs text-muted">Chưa có quyền {p} (cần để {purpose[p]}).</p>))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {account.status === 'disconnected' ? <Button size="sm" onClick={() => setConnecting(true)}>Kết nối lại</Button> : (
                      <>
                        <Button size="sm" loading={test.isPending && test.variables === account.id} onClick={() => test.mutate(account.id)}>Kiểm tra</Button>
                        <Button size="sm" icon={Settings2} onClick={() => setEditing(account)}>Thiết lập</Button>
                        <Button size="sm" variant="danger" icon={Unplug} onClick={() => void confirm({ title: `Ngắt kết nối “${account.name}”?`, body: 'Token trên máy bị xóa. Bài đang lên lịch cho Page này sẽ không được đăng. Lịch sử vẫn được giữ.', action: 'Ngắt kết nối', danger: true }).then((ok) => ok && disconnect.mutate(account.id))}>Ngắt</Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={KeyRound} title="Chưa kết nối Page nào" action={<Button variant="primary" icon={PlugZap} onClick={() => setConnecting(true)}>Kết nối Page</Button>}>Bạn cần một ứng dụng trên Meta for Developers và Page Access Token. Các bước có trong docs/FACEBOOK_SETUP.md.</EmptyState>
          )}
        </Panel>
        <Panel title="Nền tảng khác" flush>
          <ul className="divide-y">
            {platforms?.filter((p) => !p.available).map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1"><p className="font-medium">{p.name} <span className="ml-2 text-xs font-normal text-muted">Chưa hỗ trợ đăng tự động</span></p><p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">{p.note}</p></div>
                {p.docs_url && <Button asChild size="sm" variant="ghost"><a href={p.docs_url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Tài liệu chính thức</a></Button>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {connecting && <ConnectDialog required={data?.required_permissions ?? []} optional={optional} onClose={() => setConnecting(false)} />}
      {editing && <AccountDialog account={editing} onClose={() => setEditing(null)} />}
    </>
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
        <Notice title="Quyền cần có">{required.join(', ')}. Tùy chọn: {optional.join(' (số liệu), ')} (bình luận Affiliate).</Notice>
        <Notice title="Ứng dụng Meta cần ở chế độ Live">Bài đăng khi ứng dụng còn ở chế độ Development chỉ người có vai trò trong ứng dụng nhìn thấy.</Notice>
      </div>
    </Dialog>
  )
}

function AccountDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const [context, setContext] = useState(account.page_context)
  const [hashtags, setHashtags] = useState(account.preferences.default_hashtags.join(' '))
  const [cta, setCta] = useState(account.preferences.default_cta)
  const [isDefault, setDefault] = useState(account.is_default)
  const save = useAction(() => api.patch(`/accounts/facebook/${account.id}`, { page_context: context, preferences: { default_hashtags: splitList(hashtags, /[\s,]+/), default_cta: cta }, is_default: isDefault }), { success: 'Đã lưu.', refresh: ['accounts', 'render'], onDone: onClose })
  return (
    <Dialog open onClose={onClose} title={account.name} footer={<Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="space-y-4">
        <Field label="Ngữ cảnh của Page" hint="Chủ đề, đối tượng, giọng điệu. Được đưa vào prompt khi chọn Page này."><Textarea rows={6} value={context} onChange={(e) => setContext(e.target.value)} /></Field>
        <Field label="Hashtag thường dùng" hint="AI dùng làm gợi ý, không tự chèn vào bài"><Input value={hashtags} onChange={(e) => setHashtags(e.target.value)} /></Field>
        <Field label="Kêu gọi hành động thường dùng" hint="AI dùng làm gợi ý, không tự chèn vào bài"><Input value={cta} onChange={(e) => setCta(e.target.value)} /></Field>
        <Checkbox label="Chọn sẵn Page này cho video mới" checked={isDefault} onChange={setDefault} />
      </div>
    </Dialog>
  )
}
