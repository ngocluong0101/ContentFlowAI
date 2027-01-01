/** Playlists of the channel. A failure here never touches the video itself. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, ListPlus, ListVideo, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Notice, Panel, RowsSkeleton, Table, Td, Th } from '@/components/ui/display'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useCapabilities } from '@/features/channels/Overview'
import { PostSelect } from '@/features/channels/Posts'
import { ActionLog, useWrite } from '@/features/channels/useWrite'
import { api } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import { PRIVACY } from '@/lib/labels'
import type { Account } from '@/types'
import type { ChannelPost, Playlist } from '@/types/centers'

const usePlaylists = (id: number) => useQuery({ queryKey: ['playlists', id], queryFn: () => api.get<Playlist[]>(`/channels/${id}/playlists`), staleTime: 60_000 })

export function Playlists({ account }: { account: Account }) {
  const list = usePlaylists(account.id)
  const allowed = useCapabilities(account.id)?.playlists.state !== 'permission'
  const [creating, setCreating] = useState(false)
  const [adding, setAdding] = useState(false)
  const actions = <div className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" icon={ListPlus} disabled={!allowed || !list.data?.length} onClick={() => setAdding(true)}>Thêm video</Button><Button size="sm" icon={Plus} disabled={!allowed} onClick={() => setCreating(true)}>Tạo playlist</Button></div>
  return (
    <>
      {!allowed && <Notice tone="warn" title="Kênh chưa cấp quyền quản lý playlist">Bạn vẫn xem được danh sách. Để tạo hoặc thêm video, kết nối lại kênh và chọn “Quản lý lịch và playlist”.</Notice>}
      <Panel title="Playlist trên kênh" actions={actions} flush>
        {list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : !list.data ? <RowsSkeleton rows={3} /> : !list.data.length ? <EmptyState icon={ListVideo} title="Kênh chưa có playlist" /> : (
          <Table head={<><Th>Tên</Th><Th>Hiển thị</Th><Th right>Số video</Th><Th /></>}>
            {list.data.map((p) => <tr key={p.id}><Td className="min-w-48 font-medium">{p.title}{p.id === account.preferences.default_playlist_id && <span className="ml-2 text-xs font-normal text-muted">Mặc định</span>}</Td><Td>{PRIVACY[p.privacy]?.label ?? p.privacy}</Td><Td right>{formatNumber(p.count)}</Td><Td right><Button asChild size="sm" variant="ghost"><a href={p.link} target="_blank" rel="noreferrer">Mở <ExternalLink size={13} /></a></Button></Td></tr>)}
          </Table>
        )}
      </Panel>
      <ActionLog accountId={account.id} kinds="playlist_create,playlist_add" />
      {creating && <CreatePlaylist account={account} onClose={() => setCreating(false)} />}
      {adding && <AddToPlaylist account={account} onClose={() => setAdding(false)} />}
    </>
  )
}

function CreatePlaylist({ account, onClose }: { account: Account; onClose: () => void }) {
  const { write, busy } = useWrite()
  const [form, setForm] = useState({ title: '', description: '', privacy: 'private' })
  const create = async () => {
    const ok = await write({ path: `/channels/${account.id}/playlists`, body: { ...form, title: form.title.trim() }, title: `Tạo playlist trên kênh “${account.name}”?`, detail: `${form.title.trim()}, ${PRIVACY[form.privacy].label.toLowerCase()}.`, action: 'Tạo playlist', done: 'Đã tạo playlist.', refresh: ['playlists'] })
    if (ok) onClose()
  }
  return (
    <Dialog open onClose={onClose} title="Tạo playlist" footer={<Button variant="primary" loading={busy} disabled={!form.title.trim()} onClick={() => void create()}>Tạo playlist</Button>}>
      <div className="space-y-4">
        <Field label="Tên playlist"><Input maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label="Mô tả"><Textarea maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Hiển thị"><Select value={form.privacy} onChange={(e) => setForm({ ...form, privacy: e.target.value })} options={Object.entries(PRIVACY).map(([id, p]): [string, string] => [id, p.label])} /></Field>
      </div>
    </Dialog>
  )
}

export function AddToPlaylist({ account, post, onClose }: { account: Account; post?: ChannelPost; onClose: () => void }) {
  const list = usePlaylists(account.id)
  const { write, busy } = useWrite()
  const [chosen, setChosen] = useState<string | null>(null)
  const [video, setVideo] = useState({ id: post?.remote_id ?? '', title: post?.title ?? '' })
  const playlist = chosen ?? (list.data?.some((p) => p.id === account.preferences.default_playlist_id) ? account.preferences.default_playlist_id : '')
  const title = list.data?.find((p) => p.id === playlist)?.title ?? ''
  const add = async () => {
    const ok = await write({ path: `/channels/${account.id}/playlists/add`, body: { video_id: video.id, playlist_id: playlist, playlist_title: title }, title: `Thêm vào playlist “${title}”?`, detail: video.title || video.id, action: 'Thêm video', done: 'Video đã có trong playlist.', refresh: ['playlists'] })
    if (ok) onClose()
  }
  return (
    <Dialog open onClose={onClose} title="Thêm vào playlist" footer={<Button variant="primary" loading={busy} disabled={!playlist || !video.id} onClick={() => void add()}>Thêm video</Button>}>
      <div className="space-y-4">
        {post ? <p className="font-medium">{post.title}</p> : <PostSelect account={account} none="Chọn video" value={video.id} onChange={(id, p) => setVideo({ id, title: p?.title ?? '' })} />}
        {list.error ? <ErrorState error={list.error} /> : <Select aria-label="Playlist" value={playlist} onChange={(e) => setChosen(e.target.value)} options={[['', list.data ? 'Chọn playlist' : 'Đang tải'], ...(list.data ?? []).map((p): [string, string] => [p.id, p.title])]} />}
      </div>
    </Dialog>
  )
}
