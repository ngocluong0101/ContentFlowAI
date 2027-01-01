/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Archive, Brush, Captions, Clock, Database, Download, HardDrive, Palette, Plus, Ratio, Save, Send, Server, ShoppingBag, Sparkles, Trash2, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { ErrorState, Notice, PageHeader, Panel, Progress, RowsSkeleton } from '@/components/ui/display'
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { BrandKits } from '@/features/settings/BrandKits'
import { useAction, useHealth, useSettings, useTasks } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { TASK_KINDS, WEEKDAYS } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { ModelList, OwnPreset, SettingsResponse, Task, UserSettings } from '@/types'

export default function SettingsPage() {
  const { data, error, refetch } = useSettings()
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!data) return <RowsSkeleton />
  return <SettingsForm data={data} />
}

function SettingsForm({ data }: { data: SettingsResponse }) {
  const navigate = useNavigate()
  const [changes, setChanges] = useState<Partial<UserSettings>>({})
  const values = { ...data.values, ...changes }
  const set = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) =>
    setChanges((current) => {
      const next = { ...current, [key]: value }
      if (JSON.stringify(value) === JSON.stringify(data.values[key])) delete next[key]
      return next
    })
  const dirty = Object.keys(changes).length > 0
  const confirm = useConfirm()
  const save = useAction((body: Partial<UserSettings>) => api.patch('/settings', body), { success: 'Đã lưu cài đặt.', refresh: ['settings', 'health', 'models', 'presets'], onDone: () => setChanges({}) })
  const submit = async () => {
    if (changes.safety_mode === false && !(await confirm({ title: 'Tắt Chế độ an toàn?', body: 'Ứng dụng sẽ không còn giữ khoảng cách giữa các bài và cho phép đăng lại cùng một video. Tài khoản có thể bị hạn chế nếu đăng dồn dập.', action: 'Tắt', danger: true }))) return
    save.mutate(changes)
  }
  const number = (key: keyof UserSettings, label: string, min: number, max: number, hint?: string) => (
    <Field label={label} hint={hint}><Input type="number" min={min} max={max} value={values[key] as number} onChange={(e) => set(key, Number(e.target.value) as never)} /></Field>
  )
  const zones = Intl.supportedValuesOf('timeZone')
  return (
    <>
      <div className="sticky top-0 z-20 bg-canvas py-2 [&>header]:mb-0 [&>header]:gap-2 [&>header>div:first-child]:basis-auto"><PageHeader title="Cài đặt" actions={<><span className="sr-only text-support text-muted sm:not-sr-only" role="status">{dirty ? 'Có thay đổi chưa lưu' : ''}</span><Button variant="primary" icon={Save} disabled={!dirty} loading={save.isPending} onClick={() => void submit()}>{dirty ? 'Lưu thay đổi' : 'Đã lưu'}</Button></>} /></div>
      <div className="grid items-start gap-6 lg:grid-cols-[13rem_minmax(0,52rem)]">
      <nav aria-label="Mục cài đặt" className="sticky top-14 z-10 flex flex-col gap-1 bg-canvas py-1 lg:top-16">
        <Select
          aria-label="Chuyển đến mục cài đặt"
          className="lg:hidden"
          value=""
          options={[['', 'Chuyển đến mục…', true], ...SECTIONS.map(([id, label]): [string, string] => [id, label])]}
          onChange={(event) => {
            const id = event.target.value
            void navigate(`#${id}`, { replace: true })
            jump(id)
          }}
        />
        {SECTIONS.map(([id, label, icon]) => <SectionLink key={id} id={id} label={label} icon={icon} />)}
      </nav>
      <div className="min-w-0 space-y-5 [&>section]:scroll-mt-32 lg:[&>section]:scroll-mt-20">
        <Panel id="publishing" title="Đăng bài">
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Múi giờ"><Select value={values.timezone} onChange={(e) => set('timezone', e.target.value)} options={(zones.includes(values.timezone) ? zones : [values.timezone, ...zones]).map((z) => [z, z])} /></Field>
              <Field label="Phiên bản Graph API" hint="Chỉ đổi khi Meta ngừng phiên bản đang dùng"><Input value={values.graph_api_version} onChange={(e) => set('graph_api_version', e.target.value)} /></Field>
            </div>
            <Switch label="Chế độ an toàn" hint="Giữ khoảng cách giữa các bài, giới hạn số bài mỗi ngày và chặn đăng lại cùng một video" checked={values.safety_mode} onChange={(v) => set('safety_mode', v)} />
            {values.safety_mode && <div className="grid gap-4 sm:grid-cols-2">{number('safety_min_gap_minutes', 'Khoảng cách tối thiểu mỗi tài khoản (phút)', 0, 1440)}{number('safety_daily_cap', 'Tối đa mỗi tài khoản trong 24 giờ', 1, 30)}</div>}
            <div className="grid gap-4 sm:grid-cols-2">{number('missed_grace_minutes', 'Trễ tối đa vẫn được đăng (phút)', 1, 720, 'Quá mức này, bài chuyển sang Lỡ lịch và chờ bạn quyết định')}{number('max_publish_attempts', 'Số lần gửi tối đa', 1, 10)}</div>
            <div className="grid gap-4 sm:grid-cols-2">{number('youtube_upload_quota', 'Hạn mức tải lên YouTube mỗi ngày', 1, 100_000, 'Mặc định của Google là 100 lượt. Chỉ đổi khi Cloud Console ghi số khác')}{number('youtube_unit_quota', 'Hạn mức đơn vị API YouTube mỗi ngày', 1, 100_000_000, 'Mặc định của Google là 10.000 đơn vị')}</div>
          </div>
        </Panel>
        <SlotsPanel slots={values.posting_slots} onChange={(slots) => set('posting_slots', slots)} />
        <Panel id="affiliate" title="Affiliate">
          <Field label="Thông báo tiếp thị liên kết mặc định" hint="Đặt trước Affiliate Link trong mọi bài có gắn sản phẩm"><Textarea rows={2} maxLength={500} value={values.affiliate_disclosure} onChange={(e) => set('affiliate_disclosure', e.target.value)} /></Field>
        </Panel>
        <Panel id="ai" title="AI trên máy">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Địa chỉ Ollama"><Input value={values.ollama_url} onChange={(e) => set('ollama_url', e.target.value)} /></Field>
            <ModelField value={values.ollama_model} onChange={(v) => set('ollama_model', v)} />
            {number('ai_temperature', 'Độ sáng tạo', 0, 2)}
            {number('ai_timeout_seconds', 'Chờ mô hình tối đa (giây)', 10, 3600)}
            {number('ai_context_tokens', 'Giới hạn ngữ cảnh (token)', 0, 262144, '0 là theo mặc định của mô hình. Số lớn tốn thêm RAM')}
            <Field label="System prompt" className="sm:col-span-2"><Textarea rows={4} value={values.ai_system_prompt} onChange={(e) => set('ai_system_prompt', e.target.value)} /></Field>
          </div>
        </Panel>
        <WhisperPanel model={values.whisper_model} onModel={(m) => set('whisper_model', m)} dirty={'whisper_model' in changes} />
        <Panel id="storage" title="Xử lý và lưu trữ">
          <div className="grid gap-4 sm:grid-cols-2">
            {number('max_concurrent_tasks', 'Số video xử lý cùng lúc', 1, 4, 'Áp dụng sau khi khởi động lại worker')}
            {number('max_upload_mb', 'Dung lượng tệp tối đa (MB)', 10, 51200)}
            {number('min_free_disk_mb', 'Dừng khi ổ đĩa còn dưới (MB)', 100, 1000000)}
            {number('log_retention_days', 'Giữ nhật ký (ngày)', 1, 365)}
            <Field label="Mã hóa video bằng" hint="Card NVIDIA cần driver mới. Nếu không dùng được, ứng dụng tự chuyển về CPU."><Select value={values.video_encoder} onChange={(e) => set('video_encoder', e.target.value as UserSettings['video_encoder'])} options={[['cpu', 'CPU'], ['nvidia', 'Card NVIDIA']]} /></Field>
          </div>
        </Panel>
        <PresetsPanel presets={values.video_presets} onChange={(presets) => set('video_presets', presets)} />
        <BrandKits />
        <MaintenancePanel values={values} set={set} />
        <Panel id="environment" title="Môi trường">
          <dl className="grid gap-x-6 gap-y-2.5 text-support sm:grid-cols-[12rem_1fr]">
            {([['Cơ sở dữ liệu', data.environment.database], ['Thư mục video', data.environment.storage_dir], ['Thư mục sao lưu', data.environment.backup_dir], ['Nơi cất token', data.environment.secret_store], ['Meta App ID và Secret', data.environment.facebook_app_configured ? 'Đã khai báo trong .env' : 'Chưa khai báo. Không đổi được token ngắn hạn sang dài hạn.']] as const).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>
            ))}
          </dl>
        </Panel>
      </div>
      </div>
    </>
  )
}

const SECTIONS: [string, string, LucideIcon][] = [
  ['publishing', 'Đăng bài', Send],
  ['slots', 'Khung giờ', Clock],
  ['affiliate', 'Affiliate', ShoppingBag],
  ['ai', 'AI trên máy', Sparkles],
  ['whisper', 'Giọng nói', Captions],
  ['storage', 'Lưu trữ', HardDrive],
  ['presets', 'Cỡ video', Ratio],
  ['brand', 'Brand Kit', Palette],
  ['backup', 'Sao lưu', Archive],
  ['environment', 'Môi trường', Server],
]
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

function SectionLink({ id, label, icon: Icon }: { id: string; label: string; icon: LucideIcon }) {
  const { hash } = useLocation()
  const here = hash === `#${id}`
  useEffect(() => {
    if (here) jump(id)
  }, [here, id])
  return (
    <Link to={`#${id}`} replace onClick={() => jump(id)} aria-current={here ? 'location' : undefined} className={cn('hidden lg:flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-support text-muted transition-colors hover:bg-raised/70 hover:text-ink', here && 'bg-raised font-medium text-ink')}>
      <Icon size={15} /> {label}
    </Link>
  )
}

function ModelField({ value, onChange }: { value: string; onChange: (model: string) => void }) {
  const list = useQuery({ queryKey: ['models'], queryFn: () => api.get<ModelList>('/ai/models') }).data
  const names = list?.models.map((m) => m.name) ?? []
  return (
    <Field label="Mô hình mặc định" hint={list && !list.available ? 'Ollama chưa chạy nên chưa liệt kê được mô hình' : undefined}>
      <Select value={value} onChange={(e) => onChange(e.target.value)} options={[['', 'Mô hình đầu tiên tìm thấy'], ...(value && !names.includes(value) ? [value, ...names] : names).map((n) => [n, n] as [string, string])]} />
    </Field>
  )
}

function SlotsPanel({ slots, onChange }: { slots: UserSettings['posting_slots']; onChange: (slots: UserSettings['posting_slots']) => void }) {
  const set = (index: number, change: Partial<UserSettings['posting_slots'][number]>) => onChange(slots.map((s, i) => (i === index ? { ...s, ...change } : s)))
  return (
    <Panel id="slots" title="Khung giờ dùng lại" actions={<Button size="sm" icon={Plus} onClick={() => onChange([...slots, { name: 'Buổi tối', time: '20:00', weekdays: [0, 1, 2, 3, 4, 5, 6] }])}>Thêm khung giờ</Button>}>
      {slots.length ? (
        <ul className="space-y-3">
          {slots.map((slot, index) => (
            <li key={slot.id ?? index} className="flex flex-wrap items-center gap-3">
              <Input aria-label="Tên khung giờ" className="w-40" maxLength={100} value={slot.name} onChange={(e) => set(index, { name: e.target.value })} />
              <Input aria-label="Giờ" type="time" className="w-36" value={slot.time} onChange={(e) => set(index, { time: e.target.value })} />
              <div className="flex gap-1" role="group" aria-label="Ngày trong tuần">
                {WEEKDAYS.map((day, d) => {
                  const on = slot.weekdays.includes(d)
                  return <button key={day} type="button" aria-pressed={on} onClick={() => (!on || slot.weekdays.length > 1) && set(index, { weekdays: on ? slot.weekdays.filter((x) => x !== d) : [...slot.weekdays, d].sort() })} className={cn('h-9 w-9 rounded-lg border text-xs text-muted transition-colors hover:border-line-strong', on && 'border-accent bg-accent/15 font-medium text-accent-soft')}>{day}</button>
                })}
              </div>
              <IconButton label="Xóa khung giờ" icon={Trash2} onClick={() => onChange(slots.filter((_, i) => i !== index))} />
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">Lưu các giờ đăng quen thuộc để chọn nhanh khi lên lịch.</p>}
    </Panel>
  )
}

function PresetsPanel({ presets, onChange }: { presets: OwnPreset[]; onChange: (presets: OwnPreset[]) => void }) {
  const set = (index: number, change: Partial<OwnPreset>) => onChange(presets.map((p, i) => (i === index ? { ...p, ...change } : p)))
  return (
    <Panel id="presets" title="Cỡ video của bạn" actions={<Button size="sm" icon={Plus} onClick={() => onChange([...presets, { name: 'Vuông', width: 1080, height: 1080, fps: 30, fit: 'blur', container: 'mp4' }])}>Thêm cỡ</Button>}>
      {presets.length ? (
        <ul className="space-y-4">
          {presets.map((p, i) => (
            <li key={p.id ?? i} className="flex flex-wrap items-end gap-3">
              <Field label="Tên" className="w-40"><Input maxLength={100} value={p.name} onChange={(e) => set(i, { name: e.target.value })} /></Field>
              <Field label="Rộng" className="w-24"><Input type="number" min={64} max={3840} step={2} value={p.width} onChange={(e) => set(i, { width: Number(e.target.value) })} /></Field>
              <Field label="Cao" className="w-24"><Input type="number" min={64} max={3840} step={2} value={p.height} onChange={(e) => set(i, { height: Number(e.target.value) })} /></Field>
              <Field label="FPS" className="w-20"><Input type="number" min={1} max={120} value={p.fps} onChange={(e) => set(i, { fps: Number(e.target.value) })} /></Field>
              <Field label="Khi khác tỷ lệ" className="w-40"><Select value={p.fit} onChange={(e) => set(i, { fit: e.target.value })} options={[['blur', 'Nền mờ'], ['crop', 'Cắt đầy khung'], ['pad', 'Nền màu']]} /></Field>
              <IconButton label={`Xóa cỡ ${p.name}`} icon={Trash2} onClick={() => onChange(presets.filter((_, x) => x !== i))} />
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">Thêm cỡ riêng để chọn cạnh Facebook Reels và YouTube Shorts khi xử lý video. Chiều rộng và cao phải là số chẵn.</p>}
    </Panel>
  )
}

function WhisperPanel({ model, onModel, dirty }: { model: string; onModel: (model: string) => void; dirty: boolean }) {
  const whisper = useHealth().data?.whisper
  const confirm = useConfirm()
  const download = useAction(() => api.post('/whisper/download', { model, confirm: true }), { success: 'Đang tải mô hình. Theo dõi trong Hàng đợi, thẻ Xử lý video.', refresh: ['tasks', 'health'] })
  const chosen = whisper?.models.find((m) => m.name === model)
  return (
    <Panel id="whisper" title="Nhận dạng giọng nói">
      {!whisper ? <RowsSkeleton rows={1} /> : (
        <div className="space-y-4">
          {!whisper.installed && <Notice title="Faster Whisper chưa được cài">Đây là thành phần tùy chọn. Cách cài có trong docs/INSTALL.md.</Notice>}
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Mô hình" className="w-72"><Select value={model} onChange={(e) => onModel(e.target.value)} options={whisper.models.map((m) => [m.name, `${m.name}, khoảng ${formatBytes(m.size_mb * 1024 * 1024)}${m.downloaded ? ', đã tải' : ''}`])} /></Field>
            {whisper.installed && chosen && !chosen.downloaded && (
              <Button icon={Download} loading={download.isPending} disabled={dirty} onClick={() => void confirm({ title: `Tải mô hình ${model}?`, body: `Cần tải khoảng ${formatBytes(chosen.size_mb * 1024 * 1024)} từ Hugging Face. Sau đó nhận dạng chạy hoàn toàn trên máy.`, action: 'Tải mô hình' }).then((ok) => ok && download.mutate(undefined))}>Tải mô hình</Button>
            )}
          </div>
          {dirty && <p className="text-support text-muted">Lưu thay đổi trước khi tải mô hình mới.</p>}
        </div>
      )}
    </Panel>
  )
}

interface BackupFile {
  name: string
  size: number
  kind: 'full' | 'database'
}

function MaintenancePanel({ values, set }: { values: UserSettings; set: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => void }) {
  const tasks = useTasks().data?.filter((t) => t.kind.startsWith('backup_'))
  const last = tasks?.[0]
  const busy = last && ['queued', 'running'].includes(last.status)
  const files = useQuery({ queryKey: ['backups', last?.status], queryFn: () => api.get<BackupFile[]>('/backups') }).data
  const backup = useAction(() => api.post<{ name: string }>('/backups'), { success: (b) => `Đã tạo ${b.name}.`, refresh: ['backups'] })
  const full = useAction(() => api.post<Task>('/backups/full'), { success: 'Đang sao lưu. Bạn có thể tiếp tục làm việc.', refresh: ['tasks'] })
  const verify = useAction((name: string) => api.post<Task>(`/backups/${name}/verify`), { success: 'Đang kiểm tra bản sao lưu.', refresh: ['tasks'] })
  const cleanup = useAction(() => api.post<{ files_removed: number; bytes_freed: number }>('/cleanup'), { success: (r) => `Đã xóa ${r.files_removed} tệp tạm, giải phóng ${formatBytes(r.bytes_freed)}.`, refresh: ['health'] })
  return (
    <Panel id="backup" title="Sao lưu và dọn dẹp">
      <div className="space-y-5">
        <p className="text-muted">Bản đầy đủ gồm cơ sở dữ liệu và mọi video, khôi phục được trên máy khác. Token không nằm trong bản nào, nên sau khi khôi phục bạn cần kết nối lại Page.</p>
        <div className="flex flex-wrap gap-2">
          <Button icon={Archive} loading={full.isPending || Boolean(busy)} onClick={() => full.mutate(undefined)}>Sao lưu đầy đủ</Button>
          <Button icon={Database} loading={backup.isPending} onClick={() => backup.mutate(undefined)}>Chỉ cơ sở dữ liệu</Button>
          <Button variant="ghost" icon={Brush} loading={cleanup.isPending} onClick={() => cleanup.mutate(undefined)}>Dọn tệp tạm</Button>
        </div>
        {last && busy && <div><p className="mb-1.5 text-support text-muted">{TASK_KINDS[last.kind]}{last.status === 'queued' && ', đang chờ worker'}</p><Progress value={last.progress} label={TASK_KINDS[last.kind]} /></div>}
        {last?.status === 'failed' && <Notice tone="bad" title={`${TASK_KINDS[last.kind]} không thành công`}>{last.error}</Notice>}
        {last?.status === 'succeeded' && last.kind === 'backup_verify' && <Notice>{String(last.result.name)} còn nguyên vẹn, gồm {String(last.result.files)} tệp.</Notice>}
        {Boolean(files?.length) && (
          <ul className="divide-y rounded-lg border text-support">
            {files!.slice(0, 10).map((b) => (
              <li key={b.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{b.name}</span>
                <span className="tabular-nums text-muted">{formatBytes(b.size)}</span>
                {b.kind === 'full' ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => verify.mutate(b.name)}>Kiểm tra</Button> : <span className="px-2.5 text-muted">Chỉ dữ liệu</span>}
              </li>
            ))}
          </ul>
        )}
        <Switch label="Tự sao lưu cơ sở dữ liệu hằng ngày" hint="Không gồm video." checked={values.auto_backup} onChange={(v) => set('auto_backup', v)} />
        <div className="flex flex-wrap gap-4">
          <Field label="Số bản dữ liệu giữ lại" className="w-48"><Input type="number" min={1} max={60} value={values.backup_keep} onChange={(e) => set('backup_keep', Number(e.target.value))} /></Field>
          <Field label="Số bản đầy đủ giữ lại" className="w-48"><Input type="number" min={1} max={30} value={values.backup_full_keep} onChange={(e) => set('backup_full_keep', Number(e.target.value))} /></Field>
        </div>
        <p className="text-support text-muted">Khôi phục được thực hiện bằng dòng lệnh khi ứng dụng đã tắt. Xem docs/BACKUP_RESTORE.md.</p>
      </div>
    </Panel>
  )
}
