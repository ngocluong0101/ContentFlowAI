/** Vietnamese labels, tone and icon for every state in the API. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import {
  Ban,
  CalendarCheck2,
  CalendarClock,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CircleX,
  Clock,
  CloudUpload,
  Eye,
  FileText,
  Hourglass,
  Import,
  LoaderCircle,
  Lock,
  PencilLine,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'

export type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad' | 'info'

const statuses: Record<string, [string, Tone, LucideIcon]> = {
  imported: ['Đã nhập', 'neutral', Import],
  editing: ['Đang soạn', 'neutral', PencilLine],
  processing: ['Đang xử lý', 'info', LoaderCircle],
  draft: ['Bản nháp', 'neutral', FileText],
  awaiting_approval: ['Chờ duyệt', 'warn', Eye],
  approved: ['Đã duyệt', 'accent', ShieldCheck],
  paused: ['Tạm dừng bài này', 'warn', CirclePause],
  scheduled: ['Đã lên lịch', 'accent', CalendarClock],
  uploading: ['Đang tải lên', 'info', CloudUpload],
  platform_processing: ['Nền tảng đang xử lý', 'info', Hourglass],
  remote_scheduled: ['Đã hẹn trên YouTube', 'accent', CalendarCheck2],
  uploaded_private: ['Đã tải lên, riêng tư', 'neutral', Lock],
  published: ['Đã đăng', 'good', CircleCheck],
  failed: ['Thất bại', 'bad', CircleX],
  needs_review: ['Cần kiểm tra', 'warn', TriangleAlert],
  missed: ['Lỡ lịch', 'warn', Clock],
  cancelled: ['Đã hủy', 'neutral', Ban],
  queued: ['Đang chờ', 'neutral', CircleDashed],
  running: ['Đang chạy', 'info', LoaderCircle],
  waiting_user: ['Chờ bạn', 'warn', Eye],
  succeeded: ['Hoàn tất', 'good', CircleCheck],
  outdated: ['Cần dựng lại', 'warn', TriangleAlert],
  connected: ['Đã kết nối', 'good', CircleCheck],
  error: ['Có lỗi', 'bad', CircleX],
  disconnected: ['Đã ngắt', 'neutral', Ban],
  sent: ['Đã gửi, chờ xác nhận', 'info', Hourglass],
  superseded: ['Đã dừng', 'neutral', Ban],
  pending: ['Đang chờ', 'neutral', CircleDashed],
  posting: ['Đang gửi', 'info', LoaderCircle],
  posted: ['Đã bình luận', 'good', CircleCheck],
  unknown: ['Chưa rõ', 'warn', TriangleAlert],
  manual: ['Tự xử lý', 'neutral', CircleCheck],
  info: ['Thông tin', 'info', CircleDashed],
  warning: ['Cảnh báo', 'warn', TriangleAlert],
}

export function statusInfo(status: string): { label: string; tone: Tone; icon: LucideIcon } {
  const [label, tone, icon] = statuses[status] ?? [status, 'neutral', CircleDashed]
  return { label, tone, icon }
}

/** A held post is still `scheduled` for the server; people need to see that it will not go out. */
export const shownStatus = (job: { status: string; paused: boolean }) => (job.paused && job.status === 'scheduled' ? 'paused' : job.status)

export const VIDEO_STATUSES = [
  'imported',
  'editing',
  'processing',
  'draft',
  'awaiting_approval',
  'approved',
  'scheduled',
  'uploading',
  'platform_processing',
  'remote_scheduled',
  'uploaded_private',
  'published',
  'failed',
  'needs_review',
  'missed',
  'cancelled',
]
export const JOB_STATUSES = [
  'draft',
  'scheduled',
  'uploading',
  'platform_processing',
  'remote_scheduled',
  'uploaded_private',
  'published',
  'failed',
  'needs_review',
  'missed',
  'cancelled',
]

export const PLATFORM_NAMES: Record<string, string> = { facebook: 'Facebook', youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }
export const PRIVACY: Record<string, { label: string; hint: string }> = {
  private: { label: 'Riêng tư', hint: 'Chỉ bạn xem được. Nên dùng khi thử lần đầu.' },
  unlisted: { label: 'Không công khai', hint: 'Ai có liên kết đều xem được, nhưng video không hiện trên kênh.' },
  public: { label: 'Công khai', hint: 'Mọi người xem được ngay, hoặc đúng giờ nếu bạn đặt lịch trên YouTube.' },
}

export const CONTEXT_KINDS: Record<string, string> = {
  manual: 'Tự viết',
  chatgpt: 'Từ ChatGPT',
  claude: 'Từ Claude',
  gemini: 'Từ Gemini',
  script: 'Kịch bản',
  product: 'Thông tin sản phẩm',
  transcript: 'Transcript',
  file: 'Từ tệp',
}

export const FIELD_LABELS: Record<string, string> = {
  title: 'Tiêu đề',
  caption: 'Caption',
  description: 'Mô tả',
  hashtags: 'Hashtag',
  keywords: 'Từ khóa',
  hook: 'Câu mở đầu',
  cta: 'Kêu gọi hành động',
  language: 'Ngôn ngữ',
  topic: 'Chủ đề',
  audience: 'Đối tượng',
  tone: 'Giọng điệu',
}

export const TASK_KINDS: Record<string, string> = {
  process: 'Xử lý video',
  transcribe: 'Nhận dạng giọng nói',
  whisper_download: 'Tải mô hình Whisper',
  render_clip: 'Dựng clip',
  analyse: 'Phân tích video',
  ai_task: 'Viết bằng AI trên máy',
  sync_metrics: 'Cập nhật số liệu',
  backup_full: 'Sao lưu đầy đủ',
  backup_verify: 'Kiểm tra bản sao lưu',
}

/** Same keys as KINDS in backend/app/services/clips.py. */
export const CLIP_KINDS: Record<string, string> = {
  '': 'Chưa phân loại',
  intro: 'Giới thiệu',
  tutorial: 'Hướng dẫn',
  comparison: 'So sánh',
  pros: 'Ưu điểm',
  cons: 'Nhược điểm',
  review: 'Đánh giá',
}

export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
