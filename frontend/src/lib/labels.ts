/** Vietnamese labels, tone and icon for every state in the API. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import {
  Ban,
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
  platform_processing: ['Facebook đang xử lý', 'info', Hourglass],
  published: ['Đã đăng', 'good', CircleCheck],
  failed: ['Thất bại', 'bad', CircleX],
  needs_review: ['Cần kiểm tra', 'warn', TriangleAlert],
  missed: ['Lỡ lịch', 'warn', Clock],
  cancelled: ['Đã hủy', 'neutral', Ban],
  queued: ['Đang chờ', 'neutral', CircleDashed],
  running: ['Đang chạy', 'info', LoaderCircle],
  succeeded: ['Hoàn tất', 'good', CircleCheck],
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
  'published',
  'failed',
  'needs_review',
  'missed',
  'cancelled',
]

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
  backup_full: 'Sao lưu đầy đủ',
  backup_verify: 'Kiểm tra bản sao lưu',
}

export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
