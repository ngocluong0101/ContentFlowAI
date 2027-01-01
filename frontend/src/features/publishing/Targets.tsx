/** One card per destination: its own text, file and, on YouTube, the form YouTube asks for. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Link } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form'
import { useAccounts } from '@/hooks/data'
import { PRIVACY } from '@/lib/labels'
import { splitList } from '@/lib/utils'
import { YOUTUBE_DEFAULTS, type VideoDetail, type YouTubeOptions } from '@/types'

export interface TargetText {
  title: string
  caption: string
  hashtags: string
  version_id?: number | null
  youtube?: YouTubeOptions | null
}
const EMPTY: TargetText = { title: '', caption: '', hashtags: '' }

/** Categories open to uploads in most regions. YouTube has no "Shorts" category. */
export const CATEGORIES: [string, string][] = [['22', 'Mọi người và blog'], ['26', 'Hướng dẫn và phong cách'], ['28', 'Khoa học và công nghệ'], ['27', 'Giáo dục'], ['24', 'Giải trí'], ['23', 'Hài kịch'], ['10', 'Âm nhạc'], ['20', 'Trò chơi'], ['17', 'Thể thao'], ['19', 'Du lịch và sự kiện'], ['15', 'Thú cưng và động vật'], ['2', 'Ô tô và xe cộ'], ['1', 'Phim và hoạt hình'], ['25', 'Tin tức và chính trị']]
export const LANGUAGES: [string, string][] = [['vi', 'Tiếng Việt'], ['en', 'Tiếng Anh'], ['ja', 'Tiếng Nhật'], ['ko', 'Tiếng Hàn'], ['th', 'Tiếng Thái'], ['id', 'Tiếng Indonesia'], ['zh', 'Tiếng Trung'], ['', 'Không khai báo']]

interface Props {
  video: VideoDetail
  shared: { title: string; caption: string }
  targets: number[]
  overrides: Record<string, TargetText>
  onTargets: (ids: number[]) => void
  onOverride: (id: number, value: TargetText) => void
}

export function Targets({ video, shared, targets, overrides, onTargets, onOverride }: Props) {
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected' || targets.includes(a.id)) ?? []
  if (!accounts.length)
    return <Notice title="Chưa kết nối tài khoản nào">Bạn vẫn có thể xuất gói tệp để đăng tay. <Link to="/accounts" className="underline">Kết nối tài khoản</Link></Notice>
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-support font-medium text-muted">Đăng lên</legend>
      {accounts.map((account) => {
        const on = targets.includes(account.id)
        const youtube = account.platform === 'youtube'
        const value = overrides[account.id] ?? EMPTY
        const set = (change: Partial<TargetText>) => onOverride(account.id, { ...value, ...(youtube && { youtube: value.youtube ?? YOUTUBE_DEFAULTS }), ...change })
        return (
          <div key={account.id} className="rounded-lg border">
            <div className="flex items-start gap-2 p-3.5">
              <Checkbox
                className="min-w-0 flex-1"
                label={account.name}
                hint={account.status === 'disconnected' ? 'Đã ngắt kết nối' : account.status === 'error' ? account.last_error : undefined}
                checked={on}
                onChange={(next) => {
                  onTargets(next ? [...targets, account.id] : targets.filter((id) => id !== account.id))
                  if (next && youtube && !value.youtube) set({})
                }}
              />
              <PlatformIcon platform={account.platform} className="mt-0.5" />
            </div>
            {on && (
              <div className="space-y-4 border-t p-3.5">
                {youtube ? <YouTubeForm value={value} shared={shared} onChange={set} /> : (
                  <details open={Boolean(value.title || value.caption || value.hashtags)}>
                    <summary className="cursor-pointer text-support text-muted">Nội dung riêng cho Page này</summary>
                    <div className="mt-3 space-y-2">
                      <Input aria-label="Tiêu đề riêng" placeholder="Tiêu đề, bỏ trống để dùng chung" maxLength={300} value={value.title} onChange={(e) => set({ title: e.target.value })} />
                      <Textarea aria-label="Caption riêng" placeholder="Caption, bỏ trống để dùng chung" value={value.caption} onChange={(e) => set({ caption: e.target.value })} />
                      <Input aria-label="Hashtag riêng" placeholder="Hashtag, bỏ trống để dùng chung" value={value.hashtags} onChange={(e) => set({ hashtags: e.target.value })} />
                    </div>
                  </details>
                )}
                {video.versions.length > 1 && (
                  <Field label={`Phiên bản video cho ${account.name}`}>
                    <Select value={value.version_id ?? ''} onChange={(e) => set({ version_id: Number(e.target.value) || null })} options={[['', 'Dùng phiên bản chung'], ...video.versions.map((v): [number, string] => [v.id, `${v.label} (${v.width}×${v.height})`])]} />
                  </Field>
                )}
              </div>
            )}
          </div>
        )
      })}
    </fieldset>
  )
}

function YouTubeForm({ value, shared, onChange }: { value: TargetText; shared: { title: string; caption: string }; onChange: (change: Partial<TargetText>) => void }) {
  const form = value.youtube ?? YOUTUBE_DEFAULTS
  const set = (change: Partial<YouTubeOptions>) => onChange({ youtube: { ...form, ...change } })
  const title = value.title || shared.title
  return (
    <div className="space-y-4">
      <Field label="Tiêu đề trên YouTube" hint={`${title.length}/100 ký tự${value.title ? '' : ', đang dùng tiêu đề chung'}`} error={title.length > 100 ? `Dài ${title.length} ký tự, YouTube cho tối đa 100` : undefined}><Input placeholder={shared.title || 'Tiêu đề'} maxLength={300} value={value.title} onChange={(e) => onChange({ title: e.target.value })} /></Field>
      <Field label="Mô tả" hint="Bỏ trống để dùng caption chung"><Textarea rows={3} placeholder={shared.caption} value={value.caption} onChange={(e) => onChange({ caption: e.target.value })} /></Field>
      <Field label="Hashtag trong mô tả" hint="#Shorts không quyết định video có là Shorts hay không. YouTube xét theo độ dài và tỷ lệ khung hình."><Input placeholder="Bỏ trống để dùng chung" value={value.hashtags} onChange={(e) => onChange({ hashtags: e.target.value })} /></Field>
      <Field label="Hiển thị" hint={PRIVACY[form.privacy].hint}><Select value={form.privacy} onChange={(e) => set({ privacy: e.target.value as YouTubeOptions['privacy'] })} options={(['private', 'unlisted', 'public'] as const).map((p): [string, string] => [p, PRIVACY[p].label])} /></Field>
      <Field label="Video có dành cho trẻ em không?" error={form.made_for_kids === null ? 'Bắt buộc trả lời. YouTube yêu cầu chủ kênh tự khai báo.' : undefined}>
        <Select value={form.made_for_kids === null ? '' : String(form.made_for_kids)} onChange={(e) => set({ made_for_kids: e.target.value === '' ? null : e.target.value === 'true' })} options={[['', 'Chọn câu trả lời'], ['false', 'Không, video không dành cho trẻ em'], ['true', 'Có, video dành cho trẻ em']]} />
      </Field>
      <Checkbox label="Có quảng cáo trả phí" hint="Chọn khi thương hiệu trả tiền hoặc tặng sản phẩm cho video này" checked={form.paid_promotion} onChange={(on) => set({ paid_promotion: on })} />
      <Checkbox label="Có nội dung bị chỉnh sửa hoặc tổng hợp trông như thật" hint="Ví dụ người thật nói điều họ không nói, hoặc cảnh thật chưa từng xảy ra" checked={form.synthetic_media} onChange={(on) => set({ synthetic_media: on })} />
      <details>
        <summary className="cursor-pointer text-support text-muted">Thẻ, danh mục và tùy chọn khác</summary>
        <div className="mt-3 space-y-4">
          <Field label="Thẻ" hint="Cách nhau bằng dấu phẩy, tổng cộng tối đa 500 ký tự"><Input defaultValue={form.tags.join(', ')} onBlur={(e) => set({ tags: splitList(e.target.value) })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Danh mục"><Select value={form.category_id} onChange={(e) => set({ category_id: e.target.value })} options={CATEGORIES} /></Field>
            <Field label="Ngôn ngữ"><Select value={form.language} onChange={(e) => set({ language: e.target.value })} options={LANGUAGES} /></Field>
          </div>
          <Checkbox label="Báo cho người đăng ký kênh" checked={form.notify_subscribers} onChange={(on) => set({ notify_subscribers: on })} />
          <Checkbox label="Thêm Affiliate Link vào mô tả" hint="Liên kết trong mô tả Shorts không bấm được. Nên đặt link ở trang kênh hoặc video liên quan." checked={form.links_in_description} onChange={(on) => set({ links_in_description: on })} />
        </div>
      </details>
    </div>
  )
}
