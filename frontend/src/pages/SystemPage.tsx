/** Health of this computer's copy of the app, disk use, start at sign-in and stopping. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Brush, CircleCheck, CircleX, Power, RotateCw, TriangleAlert, Wifi } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SystemHealth } from '@/components/SystemHealth'
import { TaskList } from '@/components/TaskList'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, PageHeader, Panel, RowsSkeleton } from '@/components/ui/display'
import { Switch } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { useAction, useHealth, useTasks } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatBytes, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

const MARKS = { ok: [CircleCheck, 'text-good', 'Đạt'], warn: [TriangleAlert, 'text-warn', 'Cần chú ý'], fail: [CircleX, 'text-bad', 'Lỗi'] } as const

export default function SystemPage() {
  const confirm = useConfirm()
  const [stopped, setStopped] = useState(false)
  const disk = useHealth().data?.disk
  const tasks = useTasks().data
  const doctor = useQuery({ queryKey: ['doctor'], queryFn: () => api.get<{ level: keyof typeof MARKS; name: string; detail: string }[]>('/system/doctor') })
  const storage = useQuery({ queryKey: ['storage'], queryFn: () => api.get<{ id: string; label: string; size: number; files: number }[]>('/system/storage') })
  const autostart = useQuery({ queryKey: ['autostart'], queryFn: () => api.get<{ supported: boolean; enabled: boolean; path: string }>('/system/autostart') }).data
  const network = useAction(() => api.post<{ host: string; name: string; ok: boolean }[]>('/system/network'))
  const clean = useAction(() => api.post<{ files_removed: number; bytes_freed: number }>('/cleanup'), { success: (r) => `Đã xóa ${r.files_removed} tệp tạm, giải phóng ${formatBytes(r.bytes_freed)}.`, refresh: ['storage', 'health'] })
  const start = useAction((enabled: boolean) => api.put('/system/autostart', { enabled }), { success: 'Đã đổi cài đặt tự chạy.', refresh: ['autostart'] })
  const stop = useAction(() => api.post('/system/stop'), { onDone: () => setStopped(true) })
  const biggest = Math.max(1, ...(storage.data ?? []).map((s) => s.size))
  if (stopped) return <EmptyState icon={Power} title="Ứng dụng đang dừng">Bài đang tải lên được gửi nốt trước khi dừng hẳn. Chạy lại script khởi động khi bạn cần, rồi tải lại trang này.</EmptyState>
  return (
    <>
      <PageHeader title="Theo dõi hệ thống" actions={<Button variant="danger" icon={Power} loading={stop.isPending} onClick={async () => { if (await confirm({ title: 'Tắt ứng dụng?', body: 'Bài lên lịch trên máy sẽ không được đăng cho đến khi bạn mở lại. Lịch YouTube đã xác nhận vẫn chạy.', action: 'Tắt ứng dụng', danger: true })) stop.mutate(undefined) }}>Tắt ứng dụng</Button>} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Panel title="Trạng thái" flush className="overflow-hidden"><SystemHealth /></Panel>
          <Panel title="Kiểm tra cài đặt" flush actions={<Button size="sm" icon={RotateCw} loading={doctor.isFetching} onClick={() => void doctor.refetch()}>Kiểm tra lại</Button>}>
            {doctor.error && !doctor.data ? <ErrorState error={doctor.error} onRetry={() => void doctor.refetch()} /> : !doctor.data ? <RowsSkeleton rows={6} /> : (
              <ul className="divide-y">{doctor.data.map((c) => { const [Icon, tone, label] = MARKS[c.level]; return <li key={c.name} className="flex items-start gap-3 px-5 py-2.5"><Icon size={16} className={cn('mt-0.5 shrink-0', tone)} aria-label={label} /><span className="min-w-0"><span className="block font-medium">{c.name}</span><span className="block text-support text-muted [overflow-wrap:anywhere]">{c.detail}</span></span></li> })}</ul>
            )}
          </Panel>
          <Panel title="Kết nối mạng" note="Chỉ thử mở kết nối tới máy chủ của nền tảng, không gửi dữ liệu." actions={<Button size="sm" icon={Wifi} loading={network.isPending} onClick={() => network.mutate(undefined)}>Thử kết nối</Button>}>
            {network.data ? <ul className="space-y-2" aria-live="polite">{network.data.map((n) => <li key={n.host} className="flex items-center gap-2">{n.ok ? <CircleCheck size={16} className="text-good" /> : <CircleX size={16} className="text-bad" />}{n.name}: {n.ok ? 'kết nối được' : 'không kết nối được'}</li>)}</ul> : <p className="text-support text-muted">Chưa thử trong lần mở trang này.</p>}
          </Panel>
        </div>
        <div className="min-w-0 space-y-5">
          <Panel title="Khi máy ngủ, tắt hoặc mất mạng">
            <ul className="list-disc space-y-2 pl-5 leading-relaxed">
              <li><strong className="font-semibold">Facebook:</strong> máy phải bật và có mạng đúng giờ đăng. Bài lỡ giờ chuyển sang <Link to="/queue?status=missed" className="text-accent-soft hover:underline">Lỡ lịch</Link> để bạn chọn giờ mới. Ứng dụng không đăng bù hàng loạt.</li>
              <li><strong className="font-semibold">YouTube:</strong> bài ghi “Đã hẹn trên YouTube” vẫn lên đúng giờ khi máy tắt.</li>
              <li>Bài đang gửi dở chuyển sang <Link to="/queue?status=needs_review" className="text-accent-soft hover:underline">Cần kiểm tra</Link> khi ứng dụng không chắc kết quả. Ứng dụng không tự gửi lại.</li>
            </ul>
            {autostart?.supported && <div className="mt-5 border-t pt-5"><Switch label="Tự chạy khi đăng nhập vào máy" hint={<>Mặc định tắt. Khi bật, ứng dụng tạo tệp <span className="[overflow-wrap:anywhere]">{autostart.path}</span></>} checked={autostart.enabled} onChange={async (on) => { if (!on || (await confirm({ title: 'Tự chạy khi đăng nhập?', body: 'Ứng dụng chạy nền mỗi lần bạn đăng nhập vào máy, và bài đã lên lịch sẽ được đăng đúng giờ. Bạn tắt lại được ở đây.', action: 'Bật tự chạy' }))) start.mutate(on) }} /></div>}
          </Panel>
          <Panel title="Dung lượng" note={disk && `Còn ${formatBytes(disk.free)} trên ${formatBytes(disk.total)}`} actions={<Button size="sm" icon={Brush} loading={clean.isPending} onClick={() => clean.mutate(undefined)}>Dọn tệp tạm</Button>}>
            {storage.error && !storage.data ? <ErrorState error={storage.error} onRetry={() => void storage.refetch()} /> : !storage.data ? <RowsSkeleton rows={4} /> : (
              <ul className="space-y-3">{storage.data.filter((s) => s.files).map((s) => <li key={s.id}><p className="flex justify-between gap-4"><span>{s.label} <span className="text-support text-muted">({formatNumber(s.files)} tệp)</span></span><span className="shrink-0 tabular-nums">{formatBytes(s.size)}</span></p><span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-raised" aria-hidden><span className="block h-full rounded-full bg-accent" style={{ width: `${(s.size / biggest) * 100}%` }} /></span></li>)}</ul>
            )}
            <p className="mt-4 text-support text-muted">Dọn tệp tạm chỉ xóa tệp tạm quá 24 giờ và tệp xuất quá 7 ngày. Video và bản sao lưu được giữ nguyên. Xem <Link to="/settings#backup" className="text-accent-soft hover:underline">Sao lưu</Link>.</p>
          </Panel>
          <Panel title="Tác vụ nền" flush><TaskList tasks={tasks?.slice(0, 15)} /></Panel>
        </div>
      </div>
    </>
  )
}
