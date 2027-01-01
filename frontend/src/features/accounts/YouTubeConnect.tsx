/** Connecting a YouTube channel: Google client file, consent in the browser, then the user confirms the channel. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, FileKey2, LoaderCircle, PlugZap } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Avatar, Notice, Panel, Progress } from '@/components/ui/display'
import { Checkbox, Field, Textarea } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import type { Account, ConnectFlow, YouTubeQuota, YouTubeSetup } from '@/types'

const REFRESH = ['accounts', 'health', 'dashboard']

/** Each box adds one Google scope. Uploading and scheduling work with none of them. */
const EXTRAS: [keyof YouTubeSetup['optional_scopes'], string, string][] = [
  ['manage', 'Quản lý lịch và playlist', 'Đổi, hủy lịch đã đặt trên YouTube và sắp xếp playlist'],
  ['engage', 'Bình luận và phụ đề', 'Đọc bình luận, trả lời từng câu sau khi bạn xác nhận, tải phụ đề lên'],
  ['analytics', 'Số liệu YouTube Analytics', 'Thời lượng xem, nguồn lưu lượng, quốc gia. Cần bật YouTube Analytics API trong Google Cloud'],
  ['revenue', 'Doanh thu quảng cáo', 'Chỉ có dữ liệu khi kênh đã bật kiếm tiền'],
]

export function YouTubeConnectDialog({ setup, account, onClose }: { setup: YouTubeSetup; account?: Account; onClose: () => void }) {
  const client = useQueryClient()
  const [replacing, setReplacing] = useState(false)
  const [extras, setExtras] = useState(() => EXTRAS.map(([id]) => id).filter((id) => account?.permissions?.includes(setup.optional_scopes[id])))
  const [flow, setFlow] = useState<(ConnectFlow & { auth_url: string }) | null>(null)
  const start = useAction(() => api.post<ConnectFlow & { auth_url: string }>('/youtube/connect', { extras, account_id: account?.id ?? null }))
  const poll = useQuery({
    queryKey: ['youtube-connect', flow?.id],
    queryFn: () => api.get<ConnectFlow>(`/youtube/connect/${flow!.id}`),
    enabled: flow !== null,
    refetchInterval: (query) => (query.state.data && query.state.data.status !== 'waiting' ? false : 1000),
  })
  const confirm = useAction((channel_id: string) => api.post<Account>(`/youtube/connect/${flow!.id}/confirm`, { channel_id }), {
    success: (saved) => `Đã kết nối kênh ${saved.name}.`,
    refresh: REFRESH,
    onDone: () => ((finished.current = true), onClose()),
  })
  const finished = useRef(false)
  const pending = useRef<string | null>(null)
  useEffect(() => {
    pending.current = flow?.id ?? null
  }, [flow])
  // Leaving early throws away whatever Google sent.
  useEffect(() => () => void (pending.current && !finished.current && api.delete(`/youtube/connect/${pending.current}`).catch(() => undefined)), [])

  const open = () => {
    // Opened inside the click, otherwise the browser blocks it as a popup.
    const tab = window.open('', '_blank')
    start.mutate(undefined, {
      onSuccess: (next) => {
        setFlow(next)
        if (!tab) return
        tab.opener = null
        tab.location.href = next.auth_url
      },
      onError: () => tab?.close(),
    })
  }
  const state = poll.data ?? flow
  if (!setup.configured || replacing)
    return <ClientDialog replacing={setup.configured} onClose={onClose} onSaved={() => (setReplacing(false), void client.invalidateQueries({ queryKey: ['accounts'] }))} />
  return (
    <Dialog
      open
      onClose={onClose}
      title={account ? `Kết nối lại “${account.name}”` : 'Kết nối kênh YouTube'}
      footer={
        state?.status === 'choose' ? (
          <Button onClick={() => setFlow(null)}>Chọn tài khoản khác</Button>
        ) : state?.status === 'waiting' ? (
          <Button onClick={onClose}>Hủy</Button>
        ) : (
          <Button variant="primary" icon={ExternalLink} loading={start.isPending} onClick={open}>{state?.status === 'error' ? 'Thử lại' : 'Mở trang cấp quyền của Google'}</Button>
        )
      }
    >
      <div className="space-y-4">
        {state?.status === 'error' && <Notice tone="bad" title={state.message}>{state.hint}</Notice>}
        {state?.status === 'waiting' && (
          <>
            <p className="flex items-center gap-2.5 font-medium" role="status"><LoaderCircle size={17} className="animate-spin text-accent-soft" /> Đang chờ bạn cấp quyền trong tab vừa mở</p>
            <p className="text-support text-muted">Chọn đúng tài khoản Google và đúng kênh. Yêu cầu này hết hạn sau 5 phút.</p>
            <a href={flow!.auth_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-support text-accent-soft hover:underline">Không thấy tab? Mở lại <ExternalLink size={13} /></a>
          </>
        )}
        {state?.status === 'choose' && (
          <>
            <p>Google đã cấp quyền cho kênh dưới đây. Kênh chỉ được lưu sau khi bạn xác nhận.</p>
            <ul className="space-y-2">
              {state.channels.map((channel) => (
                <li key={channel.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3.5">
                  <Avatar name={channel.name} src={channel.avatar_url} className="h-10 w-10" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{channel.name}</span><span className="block truncate text-xs text-muted">{[channel.handle, channel.id].filter(Boolean).join(', ')}</span></span>
                  <Button variant="primary" icon={PlugZap} loading={confirm.isPending} onClick={() => confirm.mutate(channel.id)}>Đúng kênh này</Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {(!state || state.status === 'error') && (
          <>
            <p className="text-muted">Bạn đăng nhập và cấp quyền trên trang của Google. Ứng dụng không thấy mật khẩu của bạn.</p>
            <fieldset className="space-y-3">
              <legend className="mb-2 text-support font-medium text-muted">Quyền thêm, chỉ chọn cái bạn cần</legend>
              {EXTRAS.map(([id, label, hint]) => <Checkbox key={id} label={label} hint={hint} checked={extras.includes(id)} onChange={(on) => setExtras(on ? [...extras, id] : extras.filter((x) => x !== id))} />)}
            </fieldset>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">OAuth client: {setup.client_hint}<button type="button" className="text-accent-soft hover:underline" onClick={() => setReplacing(true)}>Đổi client</button></p>
          </>
        )}
      </div>
    </Dialog>
  )
}

function ClientDialog({ replacing, onClose, onSaved }: { replacing: boolean; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState('')
  const save = useAction(() => api.put('/youtube/client', { config: text }), { success: 'Đã lưu OAuth client.', refresh: ['accounts'], onDone: onSaved })
  return (
    <Dialog
      open
      onClose={onClose}
      title={replacing ? 'Đổi OAuth client của Google' : 'Bước 1: thêm OAuth client của Google'}
      footer={<Button variant="primary" loading={save.isPending} disabled={text.trim().length < 10} onClick={() => save.mutate(undefined)}>Lưu và tiếp tục</Button>}
    >
      <div className="space-y-4">
        <p>YouTube yêu cầu mỗi người dùng tạo một OAuth client riêng, miễn phí, trong Google Cloud. Chọn loại <strong>Desktop app</strong> rồi tải tệp JSON về. Các bước chi tiết nằm trong <code className="font-sans font-medium">docs/YOUTUBE_SETUP.md</code>.</p>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong px-4 py-5 font-medium transition-colors focus-within:ring-2 focus-within:ring-accent hover:bg-raised/60">
          <FileKey2 size={17} /> Chọn tệp client_secret….json
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void e.target.files?.[0]?.text().then(setText)} />
        </label>
        <Field label="Hoặc dán nội dung tệp" hint="Được cất trong kho bí mật trên máy, không vào cơ sở dữ liệu hay bản sao lưu."><Textarea rows={4} autoComplete="off" spellCheck={false} className="font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {replacing && <Notice tone="warn">Các kênh đã kết nối bằng client cũ sẽ phải kết nối lại.</Notice>}
      </div>
    </Dialog>
  )
}

export function QuotaPanel() {
  const { at } = useZone()
  const quota = useQuery({ queryKey: ['youtube-quota'], queryFn: () => api.get<YouTubeQuota>('/youtube/quota'), refetchInterval: 60_000 }).data
  if (!quota) return null
  return (
    <Panel title="Hạn mức YouTube API hôm nay" note={`Ước tính từ các lệnh ứng dụng này đã gọi. Đặt lại lúc ${at(quota.resets_at)}.`} actions={<Button asChild size="sm" variant="ghost"><a href={quota.console_url} target="_blank" rel="noreferrer">Xem số thật <ExternalLink size={13} /></a></Button>}>
      <dl className="grid gap-5 sm:grid-cols-2">
        {quota.buckets.map((bucket) => (
          <div key={bucket.id}>
            <dt className="mb-2 flex justify-between gap-3 text-support"><span className="text-muted">{bucket.label}</span><span className="tabular-nums">{formatNumber(bucket.used)}/{formatNumber(bucket.limit)}</span></dt>
            <dd>
              <Progress value={Math.min(1, bucket.used / bucket.limit)} label={bucket.label} />
              {bucket.state === 'exhausted' && <p className="mt-2 text-support text-bad">YouTube báo đã hết hạn mức. Ứng dụng ngừng gọi cho tới khi đặt lại.</p>}
              {bucket.state === 'warning' && <p className="mt-2 text-support text-warn">Sắp hết hạn mức hôm nay.</p>}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}
