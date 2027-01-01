/** Brand kits: one look and voice per Page or channel. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Palette, PencilLine, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { EmptyState, ErrorState, Panel, RowsSkeleton } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { Dialog, useConfirm } from '@/components/ui/overlay'
import { AssetPicker, POSITIONS } from '@/features/studio/ProcessPanel'
import { StyleFields } from '@/features/studio/SubtitlePanel'
import { useAccounts, useAction } from '@/hooks/data'
import { api } from '@/lib/api'
import { PLATFORM_NAMES } from '@/lib/labels'
import type { Asset, BrandKit } from '@/types'

const BLANK: Omit<BrandKit, 'id'> = {
  name: '',
  color: '#FFFFFF',
  logo_asset_id: null,
  logo_options: { position: 'top_right', width_percent: 18, opacity: 1, margin: 40 },
  subtitle_style: { font: 'Arial', size: 64, color: '#FFFFFF', outline_color: '#000000', outline: 4, bold: true, background: false, background_color: '#000000', position: 'bottom', margin: 320 },
  intro_asset_id: null,
  outro_asset_id: null,
  cta: '',
  language: 'vi',
  tone: '',
  account_ids: [],
}

export function BrandKits() {
  const confirm = useConfirm()
  const [open, setOpen] = useState<Omit<BrandKit, 'id'> & { id?: number } | null>(null)
  const kits = useQuery({ queryKey: ['brand-kits'], queryFn: () => api.get<BrandKit[]>('/brand-kits') })
  const accounts = useAccounts().data?.items ?? []
  const remove = useAction((id: number) => api.delete(`/brand-kits/${id}`), { success: 'Đã xóa Brand Kit.', refresh: ['brand-kits', 'clips'] })
  const ask = async (kit: BrandKit) => {
    if (await confirm({ title: `Xóa Brand Kit “${kit.name}”?`, body: 'Clip đang dùng sẽ không còn Brand Kit. Video đã dựng không đổi.', action: 'Xóa', danger: true })) remove.mutate(kit.id)
  }
  const create = <Button size="sm" icon={Plus} onClick={() => setOpen(BLANK)}>Thêm Brand Kit</Button>
  return (
    <Panel id="brand" title="Brand Kit" actions={create} note="Dùng khi dựng clip trong Studio. Lưu ngay, không cần nút lưu ở đầu trang.">
      {kits.error ? <ErrorState error={kits.error} onRetry={() => void kits.refetch()} /> : !kits.data ? <RowsSkeleton rows={2} /> : kits.data.length ? (
        <ul className="divide-y">
          {kits.data.map((kit) => (
            <li key={kit.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span aria-hidden className="h-9 w-9 shrink-0 rounded-lg border border-line-strong" style={{ background: kit.color }} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{kit.name}</p>
                <p className="truncate text-xs text-muted">{accounts.filter((a) => kit.account_ids.includes(a.id)).map((a) => a.name).join(', ') || 'Chưa gắn với Page hay kênh nào'}</p>
              </div>
              <IconButton label={`Sửa ${kit.name}`} icon={PencilLine} onClick={() => setOpen(kit)} />
              <IconButton label={`Xóa ${kit.name}`} icon={Trash2} onClick={() => void ask(kit)} />
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={Palette} title="Chưa có Brand Kit">Lưu logo, kiểu phụ đề, đoạn mở đầu, kết thúc và lời kêu gọi cho từng Page hoặc kênh.</EmptyState>}
      {open && <KitDialog kit={open} onClose={() => setOpen(null)} />}
    </Panel>
  )
}

function KitDialog({ kit, onClose }: { kit: Omit<BrandKit, 'id'> & { id?: number }; onClose: () => void }) {
  const [form, setForm] = useState(kit)
  const set = (change: Partial<BrandKit>) => setForm((current) => ({ ...current, ...change }))
  const logo = (change: Partial<BrandKit['logo_options']>) => set({ logo_options: { ...form.logo_options, ...change } })
  const assets = useQuery({ queryKey: ['assets'], queryFn: () => api.get<Asset[]>('/assets') }).data ?? []
  const accounts = useAccounts().data?.items ?? []
  const save = useAction(
    () => {
      const { id, ...body } = form
      return id ? api.put(`/brand-kits/${id}`, body) : api.post('/brand-kits', body)
    },
    { success: 'Đã lưu Brand Kit.', refresh: ['brand-kits', 'clips'], onDone: onClose },
  )
  return (
    <Dialog open onClose={onClose} size="lg" title={kit.id ? 'Sửa Brand Kit' : 'Thêm Brand Kit'} footer={<><Button variant="ghost" onClick={onClose}>Hủy</Button><Button variant="primary" disabled={!form.name.trim()} loading={save.isPending} onClick={() => save.mutate(undefined)}>Lưu Brand Kit</Button></>}>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên Brand Kit"><Input maxLength={200} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Màu nhận diện" hint="Để phân biệt trong danh sách"><input type="color" className="field h-9 p-1" value={form.color} onChange={(e) => set({ color: e.target.value })} /></Field>
        </div>
        <section className="border-t pt-5">
          <h3 className="mb-3 font-semibold">Logo, mở đầu và kết thúc</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <AssetPicker label="Ảnh logo" kind="image" assets={assets} value={String(form.logo_asset_id ?? '')} onChange={(id) => set({ logo_asset_id: Number(id) || null })} />
            {form.logo_asset_id && (
              <>
                <Field label="Vị trí logo"><Select value={form.logo_options.position} onChange={(e) => logo({ position: e.target.value })} options={POSITIONS} /></Field>
                <Field label={`Rộng ${form.logo_options.width_percent}% khung hình`}><input type="range" className="h-9 w-full" min={5} max={60} value={form.logo_options.width_percent} onChange={(e) => logo({ width_percent: Number(e.target.value) })} /></Field>
                <Field label={`Độ đậm ${Math.round(form.logo_options.opacity * 100)}%`}><input type="range" className="h-9 w-full" min={0.1} max={1} step={0.05} value={form.logo_options.opacity} onChange={(e) => logo({ opacity: Number(e.target.value) })} /></Field>
              </>
            )}
            <AssetPicker label="Video mở đầu" kind="video" assets={assets} value={String(form.intro_asset_id ?? '')} onChange={(id) => set({ intro_asset_id: Number(id) || null })} />
            <AssetPicker label="Video kết thúc" kind="video" assets={assets} value={String(form.outro_asset_id ?? '')} onChange={(id) => set({ outro_asset_id: Number(id) || null })} />
          </div>
          <p className="mt-2 text-xs text-muted">Chỉ dùng logo và video bạn có quyền sử dụng.</p>
        </section>
        <section className="border-t pt-5">
          <h3 className="mb-3 font-semibold">Kiểu phụ đề</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><StyleFields style={form.subtitle_style} onChange={(change) => set({ subtitle_style: { ...form.subtitle_style, ...change } })} /></div>
        </section>
        <section className="border-t pt-5">
          <h3 className="mb-3 font-semibold">Nội dung mặc định</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kêu gọi hành động" className="sm:col-span-2"><Textarea rows={2} maxLength={2000} value={form.cta} onChange={(e) => set({ cta: e.target.value })} /></Field>
            <Field label="Giọng điệu"><Input maxLength={300} value={form.tone} onChange={(e) => set({ tone: e.target.value })} /></Field>
            <Field label="Ngôn ngữ" hint="Ví dụ: vi, en"><Input maxLength={20} value={form.language} onChange={(e) => set({ language: e.target.value })} /></Field>
          </div>
        </section>
        {accounts.length > 0 && (
          <section className="border-t pt-5">
            <h3 className="font-semibold">Page và kênh</h3>
            <p className="mb-3 mt-1 text-xs text-muted">Được chọn sẵn làm nơi đăng cho clip mới. Bạn vẫn duyệt từng bài.</p>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {accounts.map((a) => <li key={a.id}><Checkbox label={a.name} hint={PLATFORM_NAMES[a.platform]} checked={form.account_ids.includes(a.id)} onChange={(on) => set({ account_ids: on ? [...form.account_ids, a.id] : form.account_ids.filter((id) => id !== a.id) })} /></li>)}
            </ul>
          </section>
        )}
      </div>
    </Dialog>
  )
}
