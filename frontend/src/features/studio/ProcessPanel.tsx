/** FFmpeg options for one new version. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Crosshair, ImagePlus, Play, Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select } from '@/components/ui/form'
import type { CropRect } from '@/features/studio/Player'
import type { Part } from '@/features/studio/time'
import { useAction } from '@/hooks/data'
import { api, uploadFile, withQuery } from '@/lib/api'
import { formatClock, parseClock } from '@/lib/format'
import type { Asset, Preset, VideoDetail } from '@/types'

const even = (n: number) => Math.max(16, Math.floor(n / 2) * 2)
const RATIOS: [string, number][] = [
  ['9:16', 9 / 16],
  ['4:5', 4 / 5],
  ['1:1', 1],
  ['16:9', 16 / 9],
]
export const POSITIONS: [string, string][] = [
  ['top_left', 'Trên trái'],
  ['top_right', 'Trên phải'],
  ['bottom_left', 'Dưới trái'],
  ['bottom_right', 'Dưới phải'],
]

export function ProcessPanel(props: {
  video: VideoDetail
  versionId: number
  player: RefObject<HTMLVideoElement>
  crop: CropRect | null
  onCrop: (crop: CropRect | null) => void
  parts: Part[]
  onParts: (parts: Part[]) => void
  onQueued: () => void
}) {
  const { video, crop, onCrop, parts, onParts: setParts } = props
  const source = video.versions.find((v) => v.id === props.versionId) ?? video.versions[0]
  const presets = useQuery({ queryKey: ['presets'], queryFn: () => api.get<Preset[]>('/presets'), staleTime: Infinity }).data ?? []
  const assets = useQuery({ queryKey: ['assets'], queryFn: () => api.get<Asset[]>('/assets') }).data ?? []
  const [presetId, setPresetId] = useState('facebook_reels')
  const [size, setSize] = useState({ width: '', height: '', fps: '', bitrate: '' })
  const [container, setContainer] = useState('mp4')
  const [fit, setFit] = useState('blur')
  const [padColor, setPadColor] = useState('#000000')
  const [background, setBackground] = useState('')
  const [mute, setMute] = useState(false)
  const [loudness, setLoudness] = useState(true)
  const [burn, setBurn] = useState(false)
  const [logo, setLogo] = useState({ asset: '', position: 'top_right', width: '18', opacity: '1' })
  const [label, setLabel] = useState('')
  const preset = presets.find((p) => p.id === presetId)
  const custom = !preset?.width

  const segments = parts.map((p) => ({ start: parseClock(p.start), end: parseClock(p.end) }))
  const badSegment = segments.some((s) => s.start === null || s.end === null || s.end - s.start < 0.2 || s.end > source.duration + 0.05)
  const optional = (text: string) => (text.trim() ? Number(text) : null)

  const run = useAction(
    () =>
      api.post(withQuery(`/videos/${video.id}/process`, { version_id: source.id }), {
        preset: presetId,
        label,
        segments,
        crop,
        width: custom ? optional(size.width) : preset!.width,
        height: custom ? optional(size.height) : preset!.height,
        fps: custom ? optional(size.fps) : preset!.fps,
        container: custom ? container : preset!.container,
        video_bitrate_kbps: optional(size.bitrate),
        fit,
        pad_color: padColor,
        background_asset_id: fit === 'background' && background ? Number(background) : null,
        logo: logo.asset ? { asset_id: Number(logo.asset), position: logo.position, width_percent: Number(logo.width), opacity: Number(logo.opacity) } : null,
        audio: mute ? 'mute' : 'keep',
        normalize_loudness: loudness && !mute && Boolean(source.audio_codec),
        burn_subtitles: burn,
      }),
    { success: 'Đã xếp vào hàng xử lý.', refresh: ['tasks', 'videos', 'video'], onDone: props.onQueued },
  )
  const now = () => formatClock(props.player.current?.currentTime ?? 0)
  const setPart = (index: number, change: Partial<Part>) => setParts(parts.map((p, i) => (i === index ? { ...p, ...change } : p)))

  return (
    <div className="space-y-5">
      <Group title="Khung hình đầu ra">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Preset" hint={preset?.width ? `${preset.width}×${preset.height}, ${preset.fps} fps, ${preset.container?.toUpperCase()}` : 'Bỏ trống để giữ theo nguồn'}>
            <Select value={presetId} onChange={(e) => setPresetId(e.target.value)} options={presets.map((p) => [p.id, p.name])} />
          </Field>
          <Field label="Khi khác tỷ lệ">
            <Select value={fit} onChange={(e) => setFit(e.target.value)} options={[['blur', 'Giữ trọn hình, nền mờ'], ['crop', 'Cắt cho đầy khung'], ['pad', 'Giữ trọn hình, nền màu'], ['background', 'Giữ trọn hình, nền ảnh hoặc video']]} />
          </Field>
          {fit === 'pad' && <Field label="Màu nền"><input type="color" value={padColor} onChange={(e) => setPadColor(e.target.value)} className="field h-9 p-1" /></Field>}
          {fit === 'background' && <AssetPicker label="Tệp nền" assets={assets} value={background} onChange={setBackground} />}
        </div>
        {custom && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Rộng"><Input inputMode="numeric" placeholder={String(source.width)} value={size.width} onChange={(e) => setSize({ ...size, width: e.target.value })} /></Field>
            <Field label="Cao"><Input inputMode="numeric" placeholder={String(source.height)} value={size.height} onChange={(e) => setSize({ ...size, height: e.target.value })} /></Field>
            <Field label="FPS"><Input inputMode="decimal" placeholder={String(Math.round(source.fps * 100) / 100)} value={size.fps} onChange={(e) => setSize({ ...size, fps: e.target.value })} /></Field>
            <Field label="Bitrate (kbps)"><Input inputMode="numeric" placeholder="Tự động" value={size.bitrate} onChange={(e) => setSize({ ...size, bitrate: e.target.value })} /></Field>
            <Field label="Định dạng"><Select value={container} onChange={(e) => setContainer(e.target.value)} options={['mp4', 'mov', 'mkv', 'webm'].map((c) => [c, c.toUpperCase()])} /></Field>
          </div>
        )}
      </Group>

      <Group title="Cắt thời lượng" action={<Button size="sm" icon={Plus} onClick={() => setParts([...parts, { start: now(), end: formatClock(source.duration) }])}>Thêm đoạn</Button>}>
        {parts.length === 0 && <p className="text-xs text-muted">Giữ toàn bộ video. Thêm đoạn rồi kéo hai đầu trên thanh thời gian. Nhiều đoạn sẽ thành nhiều video riêng.</p>}
        <ul className="space-y-2">
          {parts.map((part, index) => (
            <li key={index} className="flex flex-wrap items-center gap-1.5">
              <Input aria-label={`Bắt đầu đoạn ${index + 1}`} className="w-[5.5rem] tabular-nums" value={part.start} onChange={(e) => setPart(index, { start: e.target.value })} />
              <IconButton label="Bắt đầu tại vị trí đang phát" icon={Crosshair} onClick={() => setPart(index, { start: now() })} />
              <span className="text-muted">đến</span>
              <Input aria-label={`Kết thúc đoạn ${index + 1}`} className="w-[5.5rem] tabular-nums" value={part.end} onChange={(e) => setPart(index, { end: e.target.value })} />
              <IconButton label="Kết thúc tại vị trí đang phát" icon={Crosshair} onClick={() => setPart(index, { end: now() })} />
              <IconButton label="Xóa đoạn" icon={Trash2} onClick={() => setParts(parts.filter((_, i) => i !== index))} />
            </li>
          ))}
        </ul>
        {badSegment && <p className="mt-2 text-xs text-bad">Mỗi đoạn cần dài ít nhất 0,2 giây và nằm trong video ({formatClock(source.duration)}).</p>}
      </Group>

      <Group title="Cắt vùng hình">
        <CropFields source={source} crop={crop} onCrop={onCrop} />
      </Group>

      <Group title="Âm thanh và chữ">
        <div className="space-y-2.5">
          <Checkbox label="Tắt tiếng" checked={mute} onChange={setMute} />
          <Checkbox label="Chuẩn hóa âm lượng" hint="Đưa về mức âm lượng phổ biến trên mạng xã hội" checked={loudness && !mute} disabled={mute || !source.audio_codec} onChange={setLoudness} />
          <Checkbox label="Gắn cứng phụ đề vào hình" hint={video.segments.length ? `${video.segments.length} dòng đã lưu` : 'Chưa có phụ đề. Tạo ở thẻ Phụ đề.'} checked={burn} disabled={!video.segments.length} onChange={setBurn} />
        </div>
      </Group>

      <Group title="Logo">
        <div className="grid gap-3 sm:grid-cols-2">
          <AssetPicker label="Ảnh logo" kind="image" assets={assets} value={logo.asset} onChange={(asset) => setLogo({ ...logo, asset })} />
          {logo.asset && (
            <>
              <Field label="Vị trí"><Select value={logo.position} onChange={(e) => setLogo({ ...logo, position: e.target.value })} options={POSITIONS} /></Field>
              <Field label={`Rộng ${logo.width}% khung hình`}><input type="range" min={5} max={60} value={logo.width} onChange={(e) => setLogo({ ...logo, width: e.target.value })} className="h-9 w-full" /></Field>
              <Field label={`Độ đậm ${Math.round(Number(logo.opacity) * 100)}%`}><input type="range" min={0.1} max={1} step={0.05} value={logo.opacity} onChange={(e) => setLogo({ ...logo, opacity: e.target.value })} className="h-9 w-full" /></Field>
            </>
          )}
        </div>
      </Group>

      {fit === 'background' && !background && <Notice tone="warn">Chọn tệp nền trước khi xử lý.</Notice>}
      <div className="flex flex-wrap items-end gap-3 border-t pt-5">
        <Field label="Tên phiên bản (tùy chọn)" className="min-w-48 flex-1"><Input value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} /></Field>
        <Button variant="primary" icon={Play} loading={run.isPending} disabled={!preset || badSegment || (fit === 'background' && !background)} onClick={() => run.mutate(undefined)}>
          Tạo phiên bản mới
        </Button>
      </div>
    </div>
  )
}

export function CropFields({ source, crop, onCrop }: { source: { width: number; height: number }; crop: CropRect | null; onCrop: (crop: CropRect | null) => void }) {
  const cropTo = (ratio: number) => {
    const wide = source.width / source.height > ratio
    const width = even(wide ? source.height * ratio : source.width)
    const height = even(wide ? source.height : source.width / ratio)
    onCrop({ width, height, x: Math.floor((source.width - width) / 2), y: Math.floor((source.height - height) / 2) })
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {RATIOS.map(([name, ratio]) => <Button key={name} size="sm" onClick={() => cropTo(ratio)}>{name}</Button>)}
        {crop && <Button size="sm" variant="ghost" onClick={() => onCrop(null)}>Bỏ cắt</Button>}
      </div>
      {crop && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(['x', 'y', 'width', 'height'] as const).map((key) => (
            <Field key={key} label={{ x: 'Từ trái', y: 'Từ trên', width: 'Rộng', height: 'Cao' }[key]}>
              <Input type="number" min={0} value={crop[key]} onChange={(e) => onCrop({ ...crop, [key]: Number(e.target.value) })} />
            </Field>
          ))}
        </div>
      )}
    </>
  )
}

export const Group = ({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <section className="border-t pt-5 first:border-t-0 first:pt-0">
    <div className="mb-3 flex min-h-8 items-center justify-between">
      <h3 className="font-semibold">{title}</h3>
      {action}
    </div>
    {children}
  </section>
)

export function AssetPicker(props: { label: string; assets: Asset[]; value: string; onChange: (id: string) => void; kind?: Asset['kind'] }) {
  const input = useRef<HTMLInputElement>(null)
  const upload = useAction((file: File) => uploadFile<Asset>(withQuery('/assets', { filename: file.name }), file), {
    success: 'Đã tải tệp lên.',
    refresh: ['assets'],
    onDone: (asset) => (!props.kind || asset.kind === props.kind) && props.onChange(String(asset.id)),
  })
  const list = props.assets.filter((a) => !props.kind || a.kind === props.kind)
  return (
    <div className="flex items-end gap-2">
      <Field label={props.label} className="min-w-0 flex-1">
        <Select value={props.value} onChange={(e) => props.onChange(e.target.value)} options={[['', 'Không dùng'], ...list.map((a) => [a.id, a.name] as [number, string])]} />
      </Field>
      <IconButton label="Tải tệp lên" icon={ImagePlus} variant="secondary" className="h-9 w-9" loading={upload.isPending} onClick={() => input.current?.click()} />
      <input ref={input} type="file" hidden accept={props.kind ? `${props.kind}/*` : 'image/*,video/*'} onChange={(e) => (e.target.files?.[0] && upload.mutate(e.target.files[0]), (e.target.value = ''))} />
    </div>
  )
}
