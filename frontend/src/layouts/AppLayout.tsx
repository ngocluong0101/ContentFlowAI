/** Sidebar, status strip, global shortcuts. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import {
  Bot,
  CalendarDays,
  ChartNoAxesColumn,
  Clapperboard,
  History,
  Keyboard,
  LayoutDashboard,
  Library,
  ListVideo,
  Menu as MenuIcon,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  ScrollText,
  Settings,
  ShoppingBag,
  Sun,
  TextQuote,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react'
import { motion } from 'motion/react'
import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/button'
import { Dialog, Tip } from '@/components/ui/overlay'
import { RowsSkeleton } from '@/components/ui/display'
import { useAction, useHealth, useHotkey } from '@/hooks/data'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const NAV: { to: string; label: string; icon: LucideIcon; group?: string }[] = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/library', label: 'Thư viện video', icon: Library, group: 'Sản xuất' },
  { to: '/studio', label: 'Studio nội dung', icon: Clapperboard },
  { to: '/assistant', label: 'AI Assistant', icon: Bot },
  { to: '/prompts', label: 'Prompt Library', icon: TextQuote },
  { to: '/affiliate', label: 'Affiliate Manager', icon: ShoppingBag },
  { to: '/calendar', label: 'Lịch đăng bài', icon: CalendarDays, group: 'Xuất bản' },
  { to: '/queue', label: 'Hàng đợi xuất bản', icon: ListVideo },
  { to: '/accounts', label: 'Tài khoản kết nối', icon: UserRoundCog },
  { to: '/history', label: 'Lịch sử đăng bài', icon: History },
  { to: '/analytics', label: 'Phân tích hiệu suất', icon: ChartNoAxesColumn },
  { to: '/logs', label: 'Nhật ký hệ thống', icon: ScrollText, group: 'Hệ thống' },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
]

const SHORTCUTS = [
  ['[', 'Thu gọn hoặc mở thanh bên'],
  ['/', 'Tìm kiếm trong trang'],
  ['Ctrl + S', 'Lưu nội dung trong Studio'],
  ['Space', 'Phát hoặc dừng video trong Studio'],
  ['?', 'Mở bảng phím tắt'],
]

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') === 'collapsed')
  const [drawer, setDrawer] = useState(false)
  const [help, setHelp] = useState(false)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const location = useLocation()

  useEffect(() => localStorage.setItem('sidebar', collapsed ? 'collapsed' : 'open'), [collapsed])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => setDrawer(false), [location.pathname])
  useHotkey('[', () => setCollapsed((value) => !value))
  useHotkey('?', () => setHelp(true))
  useHotkey('/', () => document.querySelector<HTMLInputElement>('[data-search]')?.focus())

  return (
    <div className="flex h-screen overflow-hidden">
      {drawer && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setDrawer(false)} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-panel transition-[width,transform] duration-200 lg:static lg:translate-x-0',
          collapsed && 'lg:w-[60px]',
          drawer ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
          <img src="/icon.svg" alt="" className="h-7 w-7 shrink-0" />
          <span className={cn('truncate font-semibold tracking-tight', collapsed && 'lg:hidden')}>ContentFlow AI</span>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-3" aria-label="Điều hướng chính">
          {NAV.map((item) => (
            <div key={item.to}>
              {item.group && (
                <p
                  className={cn(
                    'px-2.5 pb-1 pt-4 text-xs text-muted/80',
                    collapsed && 'lg:mx-2 lg:my-2 lg:h-px lg:bg-line lg:p-0 lg:text-[0px]',
                  )}
                >
                  {item.group}
                </p>
              )}
              <Tip text={t(item.label)} side="right">
                {/* The wrapper keeps NavLink's className callback away from the tooltip trigger. */}
                <div>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  aria-label={t(item.label)}
                  className={({ isActive }) =>
                    cn(
                      'flex h-9 items-center gap-3 rounded-md px-2.5 text-sm text-muted transition-colors hover:bg-raised hover:text-ink',
                      isActive && 'bg-accent/15 font-medium text-accent-soft hover:bg-accent/15 hover:text-accent-soft',
                    )
                  }
                >
                  <item.icon size={17} className="shrink-0" />
                  <span className={cn('truncate', collapsed && 'lg:hidden')}>{t(item.label)}</span>
                </NavLink>
                </div>
              </Tip>
            </div>
          ))}
        </nav>
        <div className={cn('flex shrink-0 items-center gap-1 border-t p-2.5', collapsed && 'lg:flex-col')}>
          <IconButton label={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'} icon={dark ? Sun : Moon} onClick={() => setDark(!dark)} />
          <IconButton label="Phím tắt" icon={Keyboard} onClick={() => setHelp(true)} />
          <IconButton
            label={collapsed ? 'Mở thanh bên' : 'Thu gọn thanh bên'}
            icon={collapsed ? PanelLeftOpen : PanelLeftClose}
            className="hidden lg:inline-flex"
            onClick={() => setCollapsed(!collapsed)}
          />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setDrawer(true)} />
        <main className="relative min-h-0 flex-1 overflow-y-auto" id="main">
          <motion.div
            key={location.pathname.split('/')[1]}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
            className="min-h-full p-4 sm:p-6"
          >
            <Suspense fallback={<RowsSkeleton />}>
              <Outlet />
            </Suspense>
          </motion.div>
        </main>
      </div>

      <Dialog open={help} onClose={() => setHelp(false)} title="Phím tắt" size="sm">
        <dl className="divide-y">
          {SHORTCUTS.map(([key, label]) => (
            <div key={key} className="flex items-center justify-between py-2.5">
              <dt>{label}</dt>
              <dd>
                <kbd className="rounded border bg-raised px-2 py-0.5 text-xs">{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </div>
  )
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { data, isError } = useHealth()
  const pause = useAction((paused: boolean) => api.patch('/settings', { publishing_paused: paused }), {
    refresh: ['health', 'settings'],
  })
  const checks = data
    ? [
        { name: 'Worker', ok: data.worker.ok, text: data.worker.ok ? 'Đang chạy' : 'Đã dừng: bài lên lịch sẽ không được đăng' },
        { name: 'FFmpeg', ok: data.ffmpeg.ok, text: data.ffmpeg.ok ? 'Sẵn sàng' : 'Chưa cài: không nhập hay xử lý được video' },
        {
          name: 'Facebook',
          ok: data.facebook.ok,
          text: !data.facebook.connected
            ? 'Chưa kết nối Page nào'
            : data.facebook.ok
              ? `Đã kết nối ${data.facebook.connected} Page`
              : `Cần kiểm tra: ${data.facebook.problems.join(', ')}`,
        },
      ]
    : []
  return (
    <div className="flex h-14 shrink-0 items-center gap-4 border-b bg-panel px-4 sm:px-6">
      <IconButton label="Mở menu" icon={MenuIcon} className="lg:hidden" onClick={onMenu} />
      <div className="flex min-w-0 flex-1 items-center gap-4 text-xs">
        {isError && <span className="text-bad">Mất kết nối tới backend</span>}
        {checks.map((check) => (
          <Tip key={check.name} text={check.text}>
            <span tabIndex={0} className="flex items-center gap-1.5 rounded text-muted" aria-label={`${check.name}: ${check.text}`}>
              <span className={cn('h-2 w-2 rounded-full', check.ok ? 'bg-good' : 'border border-warn bg-transparent')} />
              <span className="hidden sm:inline">{check.name}</span>
            </span>
          </Tip>
        ))}
      </div>
      {data?.publishing_paused ? (
        <Button size="sm" variant="primary" icon={Play} loading={pause.isPending} onClick={() => pause.mutate(false)}>
          Tiếp tục đăng bài
        </Button>
      ) : (
        <Button size="sm" icon={Pause} loading={pause.isPending} disabled={!data} onClick={() => pause.mutate(true)}>
          Tạm dừng tất cả
        </Button>
      )}
    </div>
  )
}
