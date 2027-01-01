/** Edits one clip. The timeline and the preview edit the same form. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowLeft, ArrowUp, Clapperboard, Crosshair, Plus, Redo2, Save, Trash2, Undo2 } from 'lucide-react'
import { type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { clipLength, toRanges, type ClipEditor, type ClipForm as Form } from '@/features/studio/clipEditor'
import { AssetPicker, CropFields, Group } from '@/features/studio/ProcessPanel'
import type { Part } from '@/features/studio/time'
import { useAction, useHotkey } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatClock, formatDuration } from '@/lib/format'
import { CLIP_KINDS } from '@/lib/labels'
import type { Asset, BrandKit, Clip, Paged, Preset, Product, Recipe, TextOverlay, VideoDetail } from '@/types'

const FITS: [string, string][] = [['blur', 'Giữ trọn hình, nền mờ'], ['crop', 'Cắt cho đầy khung'], ['pad', 'Giữ trọn hình, nền màu'], ['background', 'Giữ trọn hình, nền ảnh hoặc video']]

export function ClipForm({ video, player, editor }: { video: VideoDetail; player: RefObject<HTMLVideoElement>; editor: ClipEditor }) {
  const confirm = useConfirm()
  const clip = editor.clip!
  const form = editor.form!
  const { recipe, parts } = form
  const source = video.versions.find((v) => v.kind === 'original') ?? video.versions[0]
  const presets = useQuery({ queryKey: ['presets'], queryFn: () => api.get<Preset[]>('/presets'), staleTime: Infinity }).data ?? []
  const assets = useQuery({ queryKey: ['assets'], queryFn: () => api.get<Asset[]>('/assets') }).data ?? []
  const kits = useQuery({ queryKey: ['brand-kits'], queryFn: () => api.get<BrandKit[]>('/brand-kits') }).data ?? []
  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { active: true, page_size: 200 }) }).data?.items ?? []
  const ranges = toRanges(parts, source.duration)
  const length = ranges && clipLength(ranges, recipe.speed)

  const body = (f: Form) => ({ name: f.name, kind: f.kind, ranges: toRanges(f.parts, source.duration), recipe: f.recipe, brand_kit_id: f.brand_kit_id, draft: f.draft, product_ids: f.product_ids })
  const save = useAction((f: Form) => api.patch<Clip>(`/clips/${clip.id}`, body(f)).then((saved) => (editor.saved(saved, f), saved)), { success: 'Đã lưu clip.', refresh: ['clips'] })
  const render = useAction(
    async () => {
      if (editor.dirty) await api.patch(`/clips/${clip.id}`, body(form))
      return api.post('/clips/render', { ids: [clip.id] })
    },
    { success: 'Đã lưu và xếp clip vào hàng dựng.', refresh: ['clips', 'tasks'], onDone: editor.close },
  )
  const set = (key: keyof Form, value: Form[typeof key]) => editor.set({ [key]: value }, key)
  const edit = (change: Partial<Recipe>) => editor.set({ recipe: { ...recipe, ...change } }, Object.keys(change).join())
  const now = () => formatClock(player.current?.currentTime ?? 0)
  const setPart = (index: number, change: Partial<Part>) => editor.set({ parts: parts.map((p, i) => (i === index ? { ...p, ...change } : p)) }, `part-${index}-${Object.keys(change).join()}`)
  const move = (index: number, by: number) => {
    const next = [...parts]
    next.splice(index + by, 0, ...next.splice(index, 1))
    editor.set({ parts: next })
  }
  const setText = (index: number, change: Partial<TextOverlay>) => edit({ texts: recipe.texts.map((t, i) => (i === index ? { ...t, ...change } : t)) })
  const choosePreset = (id: string) => {
    const preset = presets.find((p) => p.id === id)
    if (preset) edit({ preset: id, width: preset.width ?? null, height: preset.height ?? null, fps: preset.fps ?? null, container: preset.container ?? 'mp4', ...(preset.fit ? { fit: preset.fit } : {}) })
  }
  const close = async () => {
    if (!editor.dirty || (await confirm({ title: 'Bỏ thay đổi của clip?', body: 'Thay đổi chưa lưu của clip này sẽ mất.', action: 'Bỏ thay đổi', danger: true }))) editor.close()
  }
  const outsideField = (act: () => void) => (event: KeyboardEvent) => {
    // Typing keeps the browser's own undo.
    if (!/^(INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName)) act()
  }
  useHotkey('z', outsideField(editor.undo), { ctrl: true })
  useHotkey('y', outsideField(editor.redo), { ctrl: true })

  const silent = !source.audio_codec
  const mute = recipe.audio === 'mute'
  const preset = presets.find((p) => p.id === recipe.preset)
  const limits = length !== null && preset?.max_seconds && (length > preset.max_seconds || length < (preset.min_seconds ?? 0))
  const problem = !form.name.trim() ? 'Đặt tên cho clip.' : !ranges ? `Mỗi đoạn cần dài ít nhất 0,2 giây và nằm trong video (${formatClock(source.duration)}).` : recipe.texts.some((t) => !t.text.trim()) ? 'Có dòng chữ còn trống.' : recipe.fit === 'background' && !recipe.background_asset_id ? 'Chọn tệp nền.' : ''

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-1 border-b bg-panel px-3 py-2">
        <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => void close()}>Danh sách clip</Button>
        <span className="flex-1" />
        <IconButton label="Hoàn tác" icon={Undo2} disabled={!editor.canUndo} onClick={editor.undo} />
        <IconButton label="Làm lại" icon={Redo2} disabled={!editor.canRedo} onClick={editor.redo} />
      </div>
      <div className="space-y-5 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tên clip"><Input maxLength={200} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Loại clip"><Select value={form.kind} onChange={(e) => set('kind', e.target.value)} options={Object.entries(CLIP_KINDS)} /></Field>
        </div>

        <Group title="Đoạn lấy từ video" action={<Button size="sm" icon={Plus} onClick={() => editor.set({ parts: [...parts, { start: now(), end: formatClock(Math.min(source.duration, (player.current?.currentTime ?? 0) + 5)) }] })}>Thêm đoạn</Button>}>
          <ul className="space-y-2">
            {parts.map((part, index) => (
              <li key={index} className="flex flex-wrap items-center gap-1">
                <Input aria-label={`Bắt đầu đoạn ${index + 1}`} className="w-[5.25rem] px-2 tabular-nums" value={part.start} onChange={(e) => setPart(index, { start: e.target.value })} />
                <IconButton label="Bắt đầu tại vị trí đang phát" icon={Crosshair} onClick={() => setPart(index, { start: now() })} />
                <span className="text-muted">đến</span>
                <Input aria-label={`Kết thúc đoạn ${index + 1}`} className="w-[5.25rem] px-2 tabular-nums" value={part.end} onChange={(e) => setPart(index, { end: e.target.value })} />
                <IconButton label="Kết thúc tại vị trí đang phát" icon={Crosshair} onClick={() => setPart(index, { end: now() })} />
                {parts.length > 1 && (
                  <>
                    <IconButton label="Đưa đoạn lên trước" icon={ArrowUp} disabled={index === 0} onClick={() => move(index, -1)} />
                    <IconButton label="Đưa đoạn ra sau" icon={ArrowDown} disabled={index === parts.length - 1} onClick={() => move(index, 1)} />
                    <IconButton label="Xóa đoạn" icon={Trash2} onClick={() => editor.set({ parts: parts.filter((_, i) => i !== index) })} />
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {length !== null && <>Clip dài {formatDuration(length)}{recipe.speed !== 1 && ` ở tốc độ ${recipe.speed}x`}, chưa tính mở đầu và kết thúc. </>}
            {parts.length > 1 && 'Các đoạn được nối theo thứ tự trên.'}
          </p>
          {limits && <p className="mt-1 text-xs text-warn">{preset.name} nên dài từ {preset.min_seconds} đến {preset.max_seconds} giây.</p>}
        </Group>

        <Group title="Khung hình">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Preset" hint={recipe.width ? `${recipe.width}×${recipe.height}${recipe.fps ? `, ${recipe.fps} fps` : ''}` : `Giữ cỡ nguồn ${source.width}×${source.height}`}><Select value={recipe.preset} onChange={(e) => choosePreset(e.target.value)} options={presets.map((p) => [p.id, p.name])} /></Field>
            <Field label="Khi khác tỷ lệ"><Select value={recipe.fit} onChange={(e) => edit({ fit: e.target.value })} options={FITS} /></Field>
            {recipe.fit === 'pad' && <Field label="Màu nền"><input type="color" className="field h-9 p-1" value={recipe.pad_color} onChange={(e) => edit({ pad_color: e.target.value })} /></Field>}
            {recipe.fit === 'background' && <AssetPicker label="Tệp nền" assets={assets} value={String(recipe.background_asset_id ?? '')} onChange={(id) => edit({ background_asset_id: Number(id) || null })} />}
          </div>
          <p className="mb-2 mt-4 text-support font-medium">Cắt vùng hình</p>
          <CropFields source={source} crop={recipe.crop} onCrop={(crop) => edit({ crop })} />
        </Group>

        <Group title="Nhịp và âm thanh">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Tốc độ ${recipe.speed}x`}><input type="range" className="h-9 w-full" min={0.5} max={2} step={0.05} value={recipe.speed} onChange={(e) => edit({ speed: Number(e.target.value) })} /></Field>
            <Field label={`Âm lượng ${Math.round(recipe.volume * 100)}%`}><input type="range" className="h-9 w-full" min={0} max={3} step={0.05} disabled={mute || silent} value={recipe.volume} onChange={(e) => edit({ volume: Number(e.target.value) })} /></Field>
            <Field label="Hiện dần (giây)"><Input type="number" min={0} max={5} step={0.1} value={recipe.fade_in} onChange={(e) => edit({ fade_in: Number(e.target.value) })} /></Field>
            <Field label="Mờ dần (giây)"><Input type="number" min={0} max={5} step={0.1} value={recipe.fade_out} onChange={(e) => edit({ fade_out: Number(e.target.value) })} /></Field>
          </div>
          <div className="mt-3 space-y-2.5">
            <Checkbox label="Tắt tiếng" checked={mute} disabled={silent} onChange={(on) => edit({ audio: on ? 'mute' : 'keep' })} />
            <Checkbox label="Chuẩn hóa âm lượng" checked={recipe.normalize_loudness && !mute && !silent} disabled={mute || silent} onChange={(normalize_loudness) => edit({ normalize_loudness })} />
          </div>
        </Group>

        <Group title="Phụ đề và chữ" action={<Button size="sm" icon={Plus} disabled={recipe.texts.length >= 20} onClick={() => edit({ texts: [...recipe.texts, { text: form.draft.hook.slice(0, 200), start: 0, end: 3, position: 'top', size: 84, color: '#FFFFFF', background: true }] })}>Thêm chữ</Button>}>
          <Checkbox label="Gắn cứng phụ đề vào hình" hint={video.segments.length ? 'Dùng phụ đề đã lưu, tự khớp với đoạn cắt và tốc độ' : 'Chưa có phụ đề. Tạo ở thẻ Phụ đề.'} checked={recipe.burn_subtitles} disabled={!video.segments.length && !recipe.burn_subtitles} onChange={(burn_subtitles) => edit({ burn_subtitles })} />
          <ul className="mt-3 space-y-3">
            {recipe.texts.map((text, index) => (
              <li key={index} className="space-y-2.5 rounded-lg border bg-canvas/40 p-3">
                <div className="flex items-start gap-2">
                  <Textarea aria-label={`Chữ ${index + 1}`} rows={2} maxLength={200} placeholder="Chữ hiện trên hình" value={text.text} onChange={(e) => setText(index, { text: e.target.value })} />
                  <IconButton label="Xóa chữ" icon={Trash2} onClick={() => edit({ texts: recipe.texts.filter((_, i) => i !== index) })} />
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <Field label="Hiện từ giây"><Input type="number" min={0} step={0.1} value={text.start} onChange={(e) => setText(index, { start: Number(e.target.value) })} /></Field>
                  <Field label="Đến giây"><Input type="number" min={0} step={0.1} placeholder="Hết clip" value={text.end ?? ''} onChange={(e) => setText(index, { end: e.target.value ? Number(e.target.value) : null })} /></Field>
                  <Field label="Vị trí"><Select value={text.position} onChange={(e) => setText(index, { position: e.target.value as TextOverlay['position'] })} options={[['top', 'Trên'], ['middle', 'Giữa'], ['bottom', 'Dưới']]} /></Field>
                  <Field label="Cỡ chữ"><Input type="number" min={10} max={300} value={text.size} onChange={(e) => setText(index, { size: Number(e.target.value) })} /></Field>
                  <Field label="Màu chữ"><input type="color" className="field h-9 p-1" value={text.color} onChange={(e) => setText(index, { color: e.target.value })} /></Field>
                  <Checkbox className="mt-7" label="Hộp nền" checked={text.background} onChange={(background) => setText(index, { background })} />
                </div>
              </li>
            ))}
          </ul>
          {recipe.texts.length > 0 && <p className="mt-2 text-xs leading-relaxed text-muted">Giây tính từ đầu clip, sau phần mở đầu. Chữ hiện trong video đã dựng, không hiện ở khung xem trước.</p>}
        </Group>

        <Group title="Thương hiệu và sản phẩm">
          <Field label="Brand Kit" hint={kits.length ? 'Thêm logo, kiểu phụ đề, mở đầu, kết thúc và lời kêu gọi' : <>Chưa có Brand Kit. <Link to="/settings#brand" className="underline">Tạo trong Cài đặt</Link>.</>}>
            <Select value={form.brand_kit_id ?? ''} onChange={(e) => set('brand_kit_id', Number(e.target.value) || null)} options={[['', 'Không dùng'], ...kits.map((k): [number, string] => [k.id, k.name])]} />
          </Field>
          {products.length > 0 && (
            <details className="mt-3 rounded-lg border">
              <summary className="cursor-pointer rounded-lg px-4 py-3 font-medium transition-colors hover:bg-raised/50">Sản phẩm trong clip ({form.product_ids.length})</summary>
              <ul className="relative max-h-56 space-y-2.5 overflow-y-auto border-t p-4">
                {products.map((p) => <li key={p.id}><Checkbox label={p.name} checked={form.product_ids.includes(p.id)} onChange={(on) => set('product_ids', on ? [...form.product_ids, p.id] : form.product_ids.filter((id) => id !== p.id))} /></li>)}
              </ul>
            </details>
          )}
        </Group>

        <Group title="Nội dung nháp">
          <div className="space-y-3">
            {([['title', 'Tiêu đề', 300], ['hook', 'Câu mở đầu', 2000], ['caption', 'Caption', 20000], ['cta', 'Kêu gọi hành động', 2000]] as const).map(([key, label, max]) => (
              <Field key={key} label={label}>
                {key === 'caption' ? <Textarea rows={4} maxLength={max} value={form.draft[key]} onChange={(e) => set('draft', { ...form.draft, [key]: e.target.value })} /> : <Input maxLength={max} value={form.draft[key]} onChange={(e) => set('draft', { ...form.draft, [key]: e.target.value })} />}
              </Field>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">Được chép vào video mới ở lần dựng đầu tiên. Sau đó bạn sửa và duyệt nội dung ngay trong video đó.</p>
        </Group>
      </div>
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-panel px-5 py-3">
        <Button variant="primary" icon={Clapperboard} disabled={Boolean(problem)} loading={render.isPending} onClick={() => render.mutate(undefined)}>{editor.dirty ? 'Lưu và dựng' : 'Dựng clip'}</Button>
        <Button icon={Save} disabled={!editor.dirty || Boolean(problem)} loading={save.isPending} onClick={() => save.mutate(form)}>Lưu</Button>
        {problem ? <span className="min-w-0 flex-1 text-xs text-bad">{problem}</span> : editor.dirty && <span className="text-xs text-warn">Chưa lưu</span>}
      </div>
    </div>
  )
}
