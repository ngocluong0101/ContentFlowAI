/** Record a post made by hand on any platform. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useAction, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { toWall, wallToIso } from '@/lib/time'
import type { HistoryItem, Paged, Video } from '@/types'

export function ManualPostDialog({ onClose }: { onClose: () => void }) {
  const { zone } = useZone()
  const videos = useQuery({ queryKey: ['videos', 'manual-post'], queryFn: () => api.get<Paged<Video>>('/videos', { page_size: 100 }) }).data?.items ?? []
  const [form, setForm] = useState({ platform: 'tiktok', url: '', page_name: '', title: '', video_id: '', wall: toWall(new Date(), zone) })
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change })
  const save = useAction(
    () => api.post<HistoryItem>('/publishing/history/manual', { platform: form.platform, url: form.url, page_name: form.page_name, title: form.title, video_id: Number(form.video_id) || null, published_at: wallToIso(form.wall, zone) }),
    { success: 'Đã ghi nhận bài đăng tay.', refresh: ['jobs'], onDone: onClose },
  )
  return (
    <Dialog open onClose={onClose} title="Ghi nhận bài đã đăng tay" description="Dùng cho bài bạn tự đăng ngoài ứng dụng. Bài được đánh dấu Đăng tay và không tự lấy số liệu." footer={<Button variant="primary" loading={save.isPending} disabled={!form.url.trim() || !form.wall} onClick={() => save.mutate(undefined)}>Lưu</Button>}>
      <div className="space-y-4">
        <Field label="Nền tảng"><Select value={form.platform} onChange={(e) => set({ platform: e.target.value })} options={[['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['facebook', 'Facebook']]} /></Field>
        <Field label="Liên kết bài đăng"><Input type="url" placeholder="https://" value={form.url} onChange={(e) => set({ url: e.target.value })} /></Field>
        <Field label="Video trong thư viện"><Select value={form.video_id} onChange={(e) => set({ video_id: e.target.value })} options={[['', 'Không gắn với video nào'], ...videos.map((v): [string, string] => [String(v.id), v.name])]} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên kênh hoặc trang"><Input value={form.page_name} onChange={(e) => set({ page_name: e.target.value })} /></Field>
          <Field label="Đăng lúc"><Input type="datetime-local" max={toWall(new Date(), zone)} value={form.wall} onChange={(e) => set({ wall: e.target.value })} /></Field>
        </div>
        <Field label="Tiêu đề" hint="Bỏ trống để dùng tên video"><Input value={form.title} onChange={(e) => set({ title: e.target.value })} /></Field>
      </div>
    </Dialog>
  )
}
