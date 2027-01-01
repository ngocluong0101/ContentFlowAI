/** The three menu groups, shared by the sidebar, breadcrumb and command palette. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import {
  Banknote,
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
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}
export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Không gian làm việc',
    items: [
      { to: '/', label: 'Tổng quan', icon: LayoutDashboard },
      { to: '/library', label: 'Thư viện video', icon: Library },
      { to: '/studio', label: 'Studio nội dung', icon: Clapperboard },
      { to: '/assistant', label: 'AI Assistant', icon: Bot },
      { to: '/prompts', label: 'Prompt Library', icon: TextQuote },
      { to: '/affiliate', label: 'Affiliate Manager', icon: ShoppingBag },
      { to: '/revenue', label: 'Doanh thu', icon: Banknote },
    ],
  },
  {
    group: 'Xuất bản',
    items: [
      { to: '/calendar', label: 'Lịch đăng bài', icon: CalendarDays },
      { to: '/queue', label: 'Hàng đợi xuất bản', icon: ListVideo },
      { to: '/accounts', label: 'Tài khoản kết nối', icon: UserRoundCog },
      { to: '/history', label: 'Lịch sử đăng bài', icon: History },
      { to: '/analytics', label: 'Phân tích hiệu suất', icon: ChartNoAxesColumn },
    ],
  },
  {
    group: 'Hệ thống',
    items: [
      { to: '/logs', label: 'Nhật ký hệ thống', icon: ScrollText },
      { to: '/settings', label: 'Cài đặt', icon: Settings },
    ],
  },
]
