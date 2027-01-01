/** The menu groups, shared by the sidebar, breadcrumb and command palette. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import {
  Activity,
  Banknote,
  ClipboardList,
  Captions,
  CircleGauge,
  FileVideo,
  Image,
  KeyRound,
  Lightbulb,
  ListPlus,
  MessagesSquare,
  Microscope,
  Search,
  Bot,
  CalendarDays,
  ChartNoAxesColumn,
  Clapperboard,
  History,
  LayoutDashboard,
  Library,
  ListVideo,
  ScrollText,
  Settings,
  ShoppingBag,
  TextQuote,
  UserRoundCog,
  Workflow,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}
export interface NavGroup {
  group: string
  items: NavItem[]
  /** Folded by default; the icon stands for the whole group in the narrow sidebar. */
  platform?: 'facebook' | 'youtube'
}
export const NAV: NavGroup[] = [
  {
    group: 'Không gian làm việc',
    items: [
      { to: '/', label: 'Tổng quan', icon: LayoutDashboard },
      { to: '/library', label: 'Thư viện video', icon: Library },
      { to: '/studio', label: 'Studio nội dung', icon: Clapperboard },
      { to: '/research', label: 'Nghiên cứu nội dung', icon: Microscope },
      { to: '/ideas', label: 'Ý tưởng và kế hoạch', icon: Lightbulb },
      { to: '/automation', label: 'Quy trình tự động', icon: Workflow },
    ],
  },
  {
    group: 'Công cụ AI',
    items: [
      { to: '/assistant', label: 'AI Assistant', icon: Bot },
      { to: '/prompts', label: 'Prompt Library', icon: TextQuote },
    ],
  },
  {
    group: 'Xuất bản',
    items: [
      { to: '/calendar', label: 'Lịch đăng bài', icon: CalendarDays },
      { to: '/queue', label: 'Hàng đợi xuất bản', icon: ListVideo },
      { to: '/accounts', label: 'Tài khoản kết nối', icon: UserRoundCog },
      { to: '/history', label: 'Lịch sử đăng bài', icon: History },
    ],
  },
  {
    group: 'Facebook',
    platform: 'facebook',
    items: [
      { to: '/facebook/page', label: 'Page', icon: KeyRound },
      { to: '/facebook/posts', label: 'Bài đăng của Page', icon: FileVideo },
      { to: '/facebook/comments', label: 'Bình luận Facebook', icon: MessagesSquare },
      { to: '/facebook/insights', label: 'Facebook Insights', icon: CircleGauge },
    ],
  },
  {
    group: 'YouTube',
    platform: 'youtube',
    items: [
      { to: '/youtube/channel', label: 'Kênh', icon: KeyRound },
      { to: '/youtube/posts', label: 'Video trên kênh', icon: FileVideo },
      { to: '/youtube/seo', label: 'SEO và mô tả', icon: Search },
      { to: '/youtube/thumbnail', label: 'Thumbnail Studio', icon: Image },
      { to: '/youtube/playlists', label: 'Playlist', icon: ListPlus },
      { to: '/youtube/captions', label: 'Phụ đề YouTube', icon: Captions },
      { to: '/youtube/comments', label: 'Bình luận YouTube', icon: MessagesSquare },
      { to: '/youtube/analytics', label: 'YouTube Analytics', icon: CircleGauge },
    ],
  },
  {
    group: 'Kinh doanh và số liệu',
    items: [
      { to: '/affiliate', label: 'Affiliate Manager', icon: ShoppingBag },
      { to: '/revenue', label: 'Doanh thu', icon: Banknote },
      { to: '/analytics', label: 'Phân tích hiệu suất', icon: ChartNoAxesColumn },
      { to: '/growth', label: 'Báo cáo và thử nghiệm', icon: ClipboardList },
    ],
  },
  {
    group: 'Hệ thống',
    items: [
      { to: '/system', label: 'Theo dõi hệ thống', icon: Activity },
      { to: '/logs', label: 'Nhật ký hệ thống', icon: ScrollText },
      { to: '/settings', label: 'Cài đặt', icon: Settings },
    ],
  },
]
