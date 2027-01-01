/** Speech recognition, subtitle editing and style. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Captions, Download, FileUp, Mic, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { useAction, useHealth } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatClock, parseClock } from '@/lib/format'
import { downloadUrl } from '@/lib/utils'
import type { Segment, SubtitleStyle, VideoDetail } from '@/types'

export function SubtitlePanel(props: {
  video: VideoDetail
  player: RefObject<HTMLVideoElement>
  segments: Segment[]
  style: SubtitleStyle
  dirty: boolean
  onChange: (segments: Segment[], style: SubtitleStyle) => void
}) {
  const { video, segments, style, onChange } = props
  const whisper = useHealth().data?.whisper
  const [language, setLanguage] = useState('vi')
  const file = useRef<HTMLInputElement>(null)
  const transcribe = useAction(() => api.post(`/videos/${video.id}/transcribe`, { language }), { success: 'Đang nhận dạng giọng nói.', refresh: ['tasks', 'videos'] })
  const save = useAction(() => api.put(`/videos/${video.id}/subtitles`, { segments, style }), { success: 'Đã lưu phụ đề.', refresh: ['video', 'render'] })
  const load = useAction(async (srt: File) => api.post(`/videos/${video.id}/subtitles/import`, { text: await srt.text() }), { success: 'Đã nhập phụ đề.', refresh: ['video', 'render'] })
  const set = (index: number, change: Partial<Segment>) => onChange(segments.map((s, i) => (i === index ? { ...s, ...change } : s)), style)
  const add = () => {
    const start = Math.round((props.player.current?.currentTime ?? 0) * 100) / 100
    onChange([...segments, { start, end: Math.min(start + 2, Math.max(video.duration, start + 0.5)), text: '' }].sort((a, b) => a.start - b.start), style)
  }
  const invalid = segments.some((s) => s.end <= s.start)
  const setStyle = (change: Partial<SubtitleStyle>) => onChange(segments, { ...style, ...change })

  return (
    <div className="space-y-5 p-5">
      <div className="flex flex-wrap items-end gap-2">
        {whisper?.ready ? (
          <>
            <Field label="Ngôn ngữ nói" className="w-40"><Select value={language} onChange={(e) => setLanguage(e.target.value)} options={[['vi', 'Tiếng Việt'], ['en', 'Tiếng Anh'], ['', 'Tự nhận biết']]} /></Field>
            <Button icon={Mic} loading={transcribe.isPending} disabled={!video.audio_codec} onClick={() => transcribe.mutate(undefined)}>Nhận dạng giọng nói</Button>
          </>
        ) : null}
        <Button icon={FileUp} loading={load.isPending} onClick={() => file.current?.click()}>Nhập SRT, VTT</Button>
        <Button icon={Download} disabled={!video.segments.length} onClick={() => downloadUrl(`/api/videos/${video.id}/subtitles.srt`)}>Xuất SRT</Button>
        <Button icon={Download} disabled={!video.segments.length} onClick={() => downloadUrl(`/api/videos/${video.id}/subtitles.vtt`)}>Xuất VTT</Button>
        <input ref={file} type="file" hidden accept=".srt,.vtt,.txt" onChange={(e) => (e.target.files?.[0] && load.mutate(e.target.files[0]), (e.target.value = ''))} />
      </div>
      {whisper && !whisper.ready && (
        <Notice title="Nhận dạng giọng nói chưa sẵn sàng">
          {whisper.installed ? <>Mô hình {whisper.model} chưa được tải. <Link to="/settings" className="underline">Tải trong Cài đặt</Link>.</> : 'Faster Whisper là thành phần tùy chọn, chưa được cài. Xem hướng dẫn trong docs/INSTALL.md.'} Bạn vẫn có thể nhập SRT hoặc tự gõ phụ đề.
        </Notice>
      )}
      {segments.length ? (
        <ul className="relative max-h-96 space-y-2 overflow-y-auto pr-1">
          {segments.map((segment, index) => (
            <li key={index} className="flex flex-wrap items-center gap-2 rounded-lg border bg-canvas/40 p-2.5">
              <ClockInput label={`Bắt đầu dòng ${index + 1}`} value={segment.start} onChange={(start) => set(index, { start })} />
              <span className="text-support text-muted">đến</span>
              <ClockInput label={`Kết thúc dòng ${index + 1}`} value={segment.end} bad={segment.end <= segment.start} onChange={(end) => set(index, { end })} />
              <Textarea aria-label={`Nội dung dòng ${index + 1}`} rows={2} maxLength={1000} className="order-last w-full" value={segment.text} onChange={(e) => set(index, { text: e.target.value })} onFocus={() => props.player.current && props.player.current.paused && (props.player.current.currentTime = segment.start + 0.01)} />
              <IconButton label="Xóa dòng" className="ml-auto" icon={Trash2} onClick={() => onChange(segments.filter((_, i) => i !== index), style)} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Captions} title="Chưa có phụ đề">Dừng video ở thời điểm cần chữ rồi thêm dòng, hoặc nhập tệp SRT.</EmptyState>
      )}
      <Button size="sm" icon={Plus} onClick={add}>Thêm dòng tại vị trí phát</Button>
      <fieldset className="grid grid-cols-2 gap-3 border-t pt-5">
        <legend className="sr-only">Kiểu chữ</legend>
        <StyleFields style={style} onChange={setStyle} />
      </fieldset>
      <div className="flex items-center gap-3">
        <Button variant="primary" icon={Save} disabled={!props.dirty || invalid} loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu phụ đề</Button>
        {invalid ? <span className="text-xs text-bad">Có dòng kết thúc trước khi bắt đầu.</span> : props.dirty && <span className="text-xs text-warn">Chưa lưu</span>}
      </div>
    </div>
  )
}

/** Look of burned-in subtitles. Brand kits use the same fields. */
export function StyleFields({ style, onChange }: { style: SubtitleStyle; onChange: (change: Partial<SubtitleStyle>) => void }) {
  return (
    <>
        <Field label="Phông chữ" hint="Phải có trên máy"><Input value={style.font} maxLength={80} onChange={(e) => onChange({ font: e.target.value })} /></Field>
        <Field label="Cỡ chữ"><Input type="number" min={10} max={300} value={style.size} onChange={(e) => onChange({ size: Number(e.target.value) })} /></Field>
        <Field label="Vị trí"><Select value={style.position} onChange={(e) => onChange({ position: e.target.value as SubtitleStyle['position'] })} options={[['top', 'Trên'], ['middle', 'Giữa'], ['bottom', 'Dưới']]} /></Field>
        <Field label="Cách mép"><Input type="number" min={0} max={1500} value={style.margin} onChange={(e) => onChange({ margin: Number(e.target.value) })} /></Field>
        <Field label="Màu chữ"><input type="color" className="field h-9 p-1" value={style.color} onChange={(e) => onChange({ color: e.target.value })} /></Field>
        <Field label="Màu viền"><input type="color" className="field h-9 p-1" value={style.outline_color} onChange={(e) => onChange({ outline_color: e.target.value })} /></Field>
        <Field label={style.background ? 'Đệm quanh chữ' : 'Độ dày viền'}><Input type="number" min={0} max={20} step={0.5} value={style.outline} onChange={(e) => onChange({ outline: Number(e.target.value) })} /></Field>
        <Checkbox label="Chữ đậm" className="mt-7" checked={style.bold} onChange={(bold) => onChange({ bold })} />
        <Checkbox label="Hộp nền sau chữ" className="mt-7" checked={style.background} onChange={(background) => onChange({ background })} />
        {style.background && <Field label="Màu hộp nền"><input type="color" className="field h-9 p-1" value={style.background_color} onChange={(e) => onChange({ background_color: e.target.value })} /></Field>}
    </>
  )
}

/** Keeps what is typed until it parses, so the field never fights the user. */
function ClockInput({ label, value, bad, onChange }: { label: string; value: number; bad?: boolean; onChange: (seconds: number) => void }) {
  const [text, setText] = useState(formatClock(value))
  useEffect(() => setText((current) => (parseClock(current) === value ? current : formatClock(value))), [value])
  return (
    <Input
      aria-label={label}
      aria-invalid={bad}
      className={`w-20 shrink-0 px-2 tabular-nums ${bad ? 'border-bad' : ''}`}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const seconds = parseClock(e.target.value)
        if (seconds !== null) onChange(seconds)
      }}
      onBlur={() => setText(formatClock(value))}
    />
  )
}
