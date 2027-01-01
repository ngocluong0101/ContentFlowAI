/** Caption tracks: check the times, export, or upload to a YouTube video. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Download, ExternalLink, FileUp, ShieldCheck, Upload } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge, ErrorState, Notice, Panel, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Issues } from '@/features/channels/Issues'
import { useCapabilities } from '@/features/channels/Overview'
import { PostSelect, useChannelPosts } from '@/features/channels/Posts'
import { ActionLog, useWrite } from '@/features/channels/useWrite'
import { useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import { downloadText } from '@/lib/utils'
import type { Account, Paged, Video } from '@/types'
import type { CaptionTrack, Issue } from '@/types/centers'

const LANGUAGES: [string, string][] = [['vi', 'Tiếng Việt'], ['en', 'Tiếng Anh'], ['ja', 'Tiếng Nhật'], ['ko', 'Tiếng Hàn'], ['th', 'Tiếng Thái'], ['id', 'Tiếng Indonesia'], ['zh', 'Tiếng Trung']]

export function Captions({ account }: { account: Account }) {
  const [params, setParams] = useSearchParams()
  const remote = params.get('post') ?? ''
  const posts = useChannelPosts(account)
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
  const allowed = useCapabilities(account.id)?.captions.state !== 'permission'
  const [source, setSource] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [language, setLanguage] = useState(account.preferences.youtube.language || 'vi')
  const [name, setName] = useState('')
  const [checked, setChecked] = useState<{ issues: Issue[]; lines: number; srt: string } | null>(null)
  const { write, busy } = useWrite()
  const post = posts.find((p) => p.remote_id === remote)
  const videoId = source ?? post?.video_id ?? null
  const existing = useQuery({ queryKey: ['captions', account.id, remote], queryFn: () => api.get<CaptionTrack[]>(`/channels/${account.id}/captions`, { video_id: remote }), enabled: Boolean(remote) && allowed, retry: false })
  const check = useAction(() => api.post<{ issues: Issue[]; lines: number; srt: string }>('/channels/captions/check', { video_id: videoId, text }), { onDone: setChecked })
  const change = (next: () => void) => (next(), setChecked(null))
  const broken = checked?.issues.some((i) => i.level === 'error')
  const label = LANGUAGES.find(([id]) => id === language)?.[1] ?? language
  const upload = () => void write({ path: `/channels/${account.id}/captions`, body: { remote_id: remote, language, name, video_id: videoId, text }, title: 'Tải phụ đề này lên YouTube?', detail: `${label}, ${checked!.lines} dòng, cho “${post?.title || remote}”.`, action: 'Tải phụ đề lên', done: 'YouTube đã nhận phụ đề.', refresh: ['captions'] })
  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Phụ đề">
          <div className="space-y-4">
            <Field label="Lấy từ video trong thư viện"><Select value={videoId ?? ''} onChange={(e) => change(() => setSource(Number(e.target.value) || null))} options={[['', 'Không dùng'], ...videos.map((v): [number, string] => [v.id, v.name])]} /></Field>
            <Field label="Hoặc dán SRT, VTT" hint="Nội dung dán ở đây được dùng thay cho phụ đề của video"><Textarea rows={8} spellCheck={false} className="font-mono text-xs" value={text} onChange={(e) => change(() => setText(e.target.value))} /></Field>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="ghost"><label className="cursor-pointer focus-within:ring-2 focus-within:ring-accent"><FileUp size={15} /> Chọn tệp<input type="file" accept=".srt,.vtt" className="sr-only" onChange={(e) => void e.target.files?.[0]?.text().then((t) => change(() => setText(t)))} /></label></Button>
              <Button icon={ShieldCheck} disabled={!videoId && !text.trim()} loading={check.isPending} onClick={() => check.mutate(undefined)}>Kiểm tra mốc thời gian</Button>
            </div>
            {checked && (
              <div className="space-y-3 border-t pt-4">
                <Issues issues={checked.issues} ok={`${checked.lines} dòng, mốc thời gian hợp lệ.`} />
                <div className="flex flex-wrap gap-2"><Button size="sm" icon={Download} onClick={() => downloadText(`phu-de-${language}.srt`, checked.srt)}>Tải SRT</Button><Button size="sm" variant="ghost" icon={Download} onClick={() => downloadText(`phu-de-${language}.vtt`, toVtt(checked.srt))}>Tải VTT</Button></div>
              </div>
            )}
          </div>
        </Panel>
        <Panel title="Đưa lên YouTube">
          <div className="space-y-4">
            <Field label="Video trên kênh"><PostSelect account={account} none="Chọn video" value={remote} onChange={(id) => setParams(id ? { post: id } : {}, { replace: true })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Ngôn ngữ của phụ đề"><Select value={language} onChange={(e) => setLanguage(e.target.value)} options={LANGUAGES.some(([id]) => id === language) ? LANGUAGES : [[language, language], ...LANGUAGES]} /></Field>
              <Field label="Tên phụ đề (tùy chọn)"><Input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            </div>
            {allowed
              ? <Button variant="primary" icon={Upload} loading={busy} disabled={!remote || !checked || broken} onClick={upload}>Tải phụ đề lên</Button>
              : <Notice tone="warn" title="Kênh chưa cấp quyền tải phụ đề">Tải tệp SRT về rồi thêm trong YouTube Studio, hoặc kết nối lại kênh và chọn “Bình luận và phụ đề”.{remote && <a className="mt-2 flex items-center gap-1.5 text-accent-soft hover:underline" href={`https://studio.youtube.com/video/${remote}/translations`} target="_blank" rel="noreferrer">Mở YouTube Studio <ExternalLink size={13} /></a>}</Notice>}
            {allowed && !checked && <p className="text-support text-muted">Kiểm tra mốc thời gian trước khi tải lên.</p>}
            {remote && allowed && (
              <div className="border-t pt-4">
                <h3 className="mb-2 font-semibold">Phụ đề đã có trên video</h3>
                {existing.error ? <ErrorState error={existing.error} onRetry={() => void existing.refetch()} /> : !existing.data ? <RowsSkeleton rows={2} /> : existing.data.length ? <ul className="space-y-2">{existing.data.map((t) => <li key={t.id} className="flex flex-wrap items-center gap-2 text-support"><span className="font-medium">{t.language}</span>{t.name && <span>{t.name}</span>}<Badge>{t.automatic ? 'YouTube tự tạo' : 'Đã tải lên'}</Badge>{t.status === 'failed' && <Badge tone="bad">YouTube báo lỗi</Badge>}</li>)}</ul> : <p className="text-support text-muted">Chưa có phụ đề nào.</p>}
              </div>
            )}
          </div>
        </Panel>
      </div>
      <ActionLog accountId={account.id} kinds="caption" />
    </>
  )
}

const toVtt = (srt: string) => `WEBVTT\n\n${srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`
