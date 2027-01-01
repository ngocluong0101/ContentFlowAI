/** A cover drawn in the browser from a frame or picture, then saved, downloaded or sent to YouTube. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Download, ExternalLink, Image as ImageIcon, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Notice, Panel } from '@/components/ui/display'
import { Checkbox, Field, Input, Segmented, Select, Textarea } from '@/components/ui/form'
import { PostSelect, useChannelPosts } from '@/features/channels/Posts'
import { ActionLog, useWrite } from '@/features/channels/useWrite'
import { AssetPicker } from '@/features/studio/ProcessPanel'
import { showError } from '@/hooks/data'
import { api, uploadFile, withQuery } from '@/lib/api'
import { formatClock } from '@/lib/format'
import { downloadUrl } from '@/lib/utils'
import type { Account, Asset, BrandKit, Paged, Video } from '@/types'

const SIZES = { wide: [1280, 720], tall: [1080, 1920] } as const
type Shape = keyof typeof SIZES
const FONTS = ['Inter', 'Arial', 'Georgia', 'Verdana', 'Impact']

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error('Không đọc được ảnh.'))
  image.src = src
})

interface Look { text: string; font: string; size: number; color: string; outline: string; band: boolean; bandColor: string; position: 'top' | 'middle' | 'bottom' }

async function draw(canvas: HTMLCanvasElement, shape: Shape, base: string, logo: string, look: Look) {
  const [width, height] = SIZES[shape]
  const [picture, mark] = await Promise.all([load(base), logo ? load(logo) : null])
  await document.fonts.load(`800 40px "${look.font}"`).catch(() => undefined)
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  const scale = Math.max(width / picture.width, height / picture.height)
  g.drawImage(picture, (width - picture.width * scale) / 2, (height - picture.height * scale) / 2, picture.width * scale, picture.height * scale)
  const pad = width * 0.05
  if (mark) {
    const w = width * 0.16
    g.drawImage(mark, width - w - pad, pad, w, (mark.height / mark.width) * w)
  }
  if (!look.text.trim()) return
  const size = (width * look.size) / 100
  g.font = `800 ${size}px "${look.font}", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const rows: string[] = []
  for (const line of look.text.split('\n')) {
    let row = ''
    for (const word of line.split(' ')) {
      if (row && g.measureText(`${row} ${word}`).width > width - pad * 2) { rows.push(row); row = word }
      else row = row ? `${row} ${word}` : word
    }
    rows.push(row)
  }
  const step = size * 1.2
  const block = rows.length * step
  const top = look.position === 'top' ? pad : look.position === 'middle' ? (height - block) / 2 : height - block - pad
  if (look.band) {
    g.fillStyle = look.bandColor
    g.fillRect(0, top - size * 0.25, width, block + size * 0.5)
  }
  rows.forEach((row, i) => {
    const y = top + step * (i + 0.5)
    if (!look.band) {
      g.lineJoin = 'round'
      g.lineWidth = size * 0.16
      g.strokeStyle = look.outline
      g.strokeText(row, width / 2, y)
    }
    g.fillStyle = look.color
    g.fillText(row, width / 2, y)
  })
}

export function Thumbnail({ account }: { account?: Account }) {
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const remote = params.get('post') ?? ''
  const posts = useChannelPostsMaybe(account)
  const post = posts.find((p) => p.remote_id === remote)
  const videos = useQuery({ queryKey: ['videos', 'picker'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 200 }) }).data?.items ?? []
  const assets = useQuery({ queryKey: ['assets'], queryFn: () => api.get<Asset[]>('/assets') }).data ?? []
  const kits = useQuery({ queryKey: ['brand-kits'], queryFn: () => api.get<BrandKit[]>('/brand-kits') }).data ?? []
  const [picked, setPicked] = useState<number | null>(Number(params.get('video')) || null)
  const [at, setAt] = useState(1)
  const [frame, setFrame] = useState(1)
  const [picture, setPicture] = useState('')
  const [logo, setLogo] = useState('')
  const [chosenShape, setShape] = useState<Shape | null>(null)
  const [look, setLook] = useState<Look>({ text: '', font: 'Inter', size: 9, color: '#ffffff', outline: '#000000', band: false, bandColor: '#000000', position: 'bottom' })
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { write, busy } = useWrite()
  const video = videos.find((v) => v.id === (picked ?? post?.video_id))
  const shape = chosenShape ?? (video && video.height > video.width ? 'tall' : 'wide')
  const base = picture ? `/api/assets/${picture}/file` : video ? `/api/videos/${video.id}/frame?at=${Math.min(frame, Math.max(0, video.duration - 0.1))}` : ''
  const mark = logo ? `/api/assets/${logo}/file` : ''
  const set = (change: Partial<Look>) => setLook({ ...look, ...change })

  useEffect(() => {
    if (!base || !canvas.current) return
    let current = true
    // Drawn aside first, so a slow older frame cannot replace a newer one.
    const next = document.createElement('canvas')
    draw(next, shape, base, mark, look).then(
      () => {
        if (!current || !canvas.current) return
        canvas.current.width = next.width
        canvas.current.height = next.height
        canvas.current.getContext('2d')!.drawImage(next, 0, 0)
        setReady(true)
        setProblem('')
      },
      (error: unknown) => current && setProblem(error instanceof Error ? error.message : String(error)),
    )
    return () => void (current = false)
  }, [base, mark, shape, look])

  const store = async () => {
    const blob = await new Promise<Blob | null>((done) => canvas.current!.toBlob(done, 'image/jpeg', 0.92))
    if (!blob) throw new Error('Trình duyệt không xuất được ảnh.')
    const name = `thumbnail-${(video?.name ?? 'anh').slice(0, 60)}.jpg`
    const asset = await uploadFile<Asset>(withQuery('/assets', { filename: name }), new File([blob], name, { type: 'image/jpeg' }))
    void client.invalidateQueries({ queryKey: ['assets'] })
    return asset
  }
  const run = async (then: (asset: Asset) => unknown) => {
    setSaving(true)
    try {
      await then(await store())
    } catch (error) {
      showError(error)
    } finally {
      setSaving(false)
    }
  }
  const send = () => run((asset) => write({ path: `/channels/${account!.id}/thumbnail`, body: { remote_id: remote, asset_id: asset.id }, title: 'Đổi thumbnail trên YouTube?', detail: `Ảnh đang có của “${post?.title || remote}” sẽ bị thay.`, action: 'Đổi thumbnail', done: 'YouTube đã nhận thumbnail.' }))
  const applyKit = (id: number) => {
    const kit = kits.find((k) => k.id === id)
    if (!kit) return
    setLogo(String(kit.logo_asset_id ?? ''))
    set({ color: kit.subtitle_style.color, outline: kit.subtitle_style.outline_color, bandColor: kit.color, font: FONTS.includes(kit.subtitle_style.font) ? kit.subtitle_style.font : look.font })
  }
  return (
    <>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel title="Xem trước" actions={<Segmented label="Khung ảnh" value={shape} onChange={setShape} options={[{ value: 'wide', label: '16:9' }, { value: 'tall', label: '9:16' }]} />}>
          {base ? <canvas ref={canvas} role="img" aria-label="Thumbnail xem trước" className={shape === 'tall' ? 'mx-auto max-h-[34rem] max-w-full rounded-lg bg-raised' : 'w-full rounded-lg bg-raised'} /> : <div className="grid aspect-video place-items-center rounded-lg border border-dashed border-line-strong px-6 text-center text-muted"><span><ImageIcon size={24} className="mx-auto mb-2" />Chọn video hoặc ảnh để bắt đầu</span></div>}
          {problem && <div className="mt-3"><Notice tone="bad">{problem}</Notice></div>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button icon={Download} disabled={!base || !ready} loading={saving && !busy} onClick={() => void run((asset) => downloadUrl(`/api/assets/${asset.id}/file`))}>Lưu và tải ảnh</Button>
            {account && <Button variant="primary" icon={Upload} disabled={!base || !ready || !remote} loading={busy} onClick={() => void send()}>Đặt trên YouTube</Button>}
            {remote && <Button asChild variant="ghost"><a href={`https://studio.youtube.com/video/${remote}/edit`} target="_blank" rel="noreferrer">YouTube Studio <ExternalLink size={13} /></a></Button>}
          </div>
          <p className="mt-3 text-support text-muted">YouTube có thể từ chối nếu kênh chưa xác minh số điện thoại. Với Shorts, ảnh có thể không hiện ở mọi nơi. Khi bị từ chối, tải ảnh về rồi đặt trong YouTube Studio.</p>
        </Panel>
        <Panel title="Thiết kế">
          <div className="space-y-4">
            {account && <Field label="Video trên kênh"><PostSelect account={account} none="Chỉ làm ảnh, chưa đưa lên" value={remote} onChange={(id) => setParams(id ? { post: id } : {}, { replace: true })} /></Field>}
            <Field label="Lấy khung hình từ video"><Select value={video?.id ?? ''} onChange={(e) => (setPicked(Number(e.target.value) || null), setPicture(''))} options={[['', 'Chọn video'], ...videos.map((v): [number, string] => [v.id, v.name])]} /></Field>
            {video && !picture && <Field label={`Thời điểm ${formatClock(at)}`}><input type="range" className="h-9 w-full" min={0} max={Math.max(0.1, video.duration - 0.1)} step={0.1} value={Math.min(at, video.duration)} onChange={(e) => setAt(Number(e.target.value))} onPointerUp={() => setFrame(at)} onKeyUp={() => setFrame(at)} /></Field>}
            {video && !picture && frame !== at && <Button size="sm" icon={Camera} onClick={() => setFrame(at)}>Lấy khung hình này</Button>}
            <AssetPicker label="Hoặc dùng ảnh có sẵn" kind="image" assets={assets} value={picture} onChange={setPicture} />
            <Field label="Chữ trên ảnh"><Textarea rows={2} maxLength={200} value={look.text} onChange={(e) => set({ text: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Font"><Select value={look.font} onChange={(e) => set({ font: e.target.value })} options={FONTS.map((f) => [f, f])} /></Field>
              <Field label="Vị trí chữ"><Select value={look.position} onChange={(e) => set({ position: e.target.value as Look['position'] })} options={[['top', 'Trên'], ['middle', 'Giữa'], ['bottom', 'Dưới']]} /></Field>
              <Field label="Cỡ chữ"><input type="range" className="h-9 w-full" min={4} max={18} step={0.5} value={look.size} onChange={(e) => set({ size: Number(e.target.value) })} /></Field>
              <Field label="Màu chữ"><Input type="color" className="p-1" value={look.color} onChange={(e) => set({ color: e.target.value })} /></Field>
              {look.band ? <Field label="Màu nền chữ"><Input type="color" className="p-1" value={look.bandColor} onChange={(e) => set({ bandColor: e.target.value })} /></Field> : <Field label="Màu viền chữ"><Input type="color" className="p-1" value={look.outline} onChange={(e) => set({ outline: e.target.value })} /></Field>}
            </div>
            <Checkbox label="Đặt chữ trên dải màu" checked={look.band} onChange={(band) => set({ band })} />
            <AssetPicker label="Logo" kind="image" assets={assets} value={logo} onChange={setLogo} />
            {kits.length > 0 && <Field label="Lấy màu và logo từ Brand Kit"><Select value="" onChange={(e) => applyKit(Number(e.target.value))} options={[['', 'Chọn Brand Kit'], ...kits.map((k): [number, string] => [k.id, k.name])]} /></Field>}
          </div>
        </Panel>
      </div>
      {account && <ActionLog accountId={account.id} kinds="thumbnail" />}
    </>
  )
}

const NOBODY = { id: 0, platform: 'youtube' } as Account
const useChannelPostsMaybe = (account?: Account) => useChannelPosts(account ?? NOBODY)
