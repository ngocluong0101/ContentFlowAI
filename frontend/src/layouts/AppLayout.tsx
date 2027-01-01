/** Application frame and global shortcuts. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as Drawer from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { motion, MotionConfig } from 'motion/react'
import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Kbd, Skeleton } from '@/components/ui/display'
import { Dialog } from '@/components/ui/overlay'
import { QuickActions } from '@/features/quick/QuickActions'
import { useAction, useHealth, useHotkey } from '@/hooks/data'
import { CommandPalette } from '@/layouts/CommandPalette'
import { Sidebar } from '@/layouts/Sidebar'
import { Topbar } from '@/layouts/Topbar'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const SHORTCUTS: [string[], string][] = [
  [['Ctrl', 'K'], 'Tìm kiếm và lệnh nhanh'],
  [['['], 'Thu gọn hoặc mở thanh bên'],
  [['/'], 'Tìm kiếm trong trang'],
  [['Ctrl', 'S'], 'Lưu nội dung trong Studio'],
  [['Space'], 'Phát hoặc dừng video trong Studio'],
  [['←', '→'], 'Tua 1 giây khi thanh thời gian được chọn'],
  [['?'], 'Mở bảng phím tắt'],
]

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') === 'collapsed')
  const [drawer, setDrawer] = useState(false)
  const [help, setHelp] = useState(false)
  const [search, setSearch] = useState(false)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const location = useLocation()
  const paused = useHealth().data?.publishing_paused
  const pause = useAction((value: boolean) => api.patch('/settings', { publishing_paused: value }), {
    success: () => (paused ? 'Đã tiếp tục đăng bài.' : 'Đã tạm dừng toàn bộ hoạt động đăng.'),
    refresh: ['health', 'settings'],
  })
  const togglePause = () => pause.mutate(!paused)
  const toggleTheme = () => setDark((value) => !value)

  useEffect(() => localStorage.setItem('sidebar', collapsed ? 'collapsed' : 'open'), [collapsed])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    setDrawer(false)
    if (!location.hash) document.getElementById('main')?.scrollTo(0, 0)
  }, [location.pathname, location.hash])
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)')
    const closeDrawer = () => setDrawer(false)
    desktop.addEventListener('change', closeDrawer)
    return () => desktop.removeEventListener('change', closeDrawer)
  }, [])
  useHotkey('[', () => setCollapsed((value) => !value))
  useHotkey('?', () => setHelp(true))
  useHotkey('k', () => setSearch((value) => !value), { ctrl: true })
  useHotkey('/', () => document.querySelector<HTMLInputElement>('[data-search]')?.focus())

  // The Studio fills the window instead of scrolling as a page.
  const studio = /^\/studio\/./.test(location.pathname)
  return (
    <MotionConfig reducedMotion="user">
      <QuickActions>
        <a href="#main" className="fixed left-3 top-3 z-[70] -translate-y-20 rounded-lg bg-accent px-4 py-2 font-medium text-accent-ink focus:translate-y-0">Tới nội dung chính</a>
        <div className="flex h-dvh overflow-hidden">
          <Sidebar collapsed={collapsed} open={false} onToggle={() => setCollapsed(!collapsed)} />
          <Drawer.Root open={drawer} onOpenChange={setDrawer}>
            <Drawer.Portal>
              <Drawer.Overlay className="fixed inset-0 z-30 animate-fade-in bg-black/50" />
              <Drawer.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-40 w-60" onCloseAutoFocus={(event) => {
                event.preventDefault()
                document.getElementById('open-nav')?.focus()
              }}>
                <Drawer.Title className="sr-only">Điều hướng</Drawer.Title>
                <Drawer.Close aria-label="Đóng menu" className="absolute right-1 top-4 z-50 grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-raised"><X size={18} /></Drawer.Close>
                <div onClick={(event) => { if ((event.target as Element).closest('a')) setDrawer(false) }}>
                  <Sidebar collapsed={false} open onToggle={() => setDrawer(false)} />
                </div>
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
          <div className="app-canvas flex min-w-0 flex-1 flex-col">
            <Topbar onMenu={() => setDrawer(true)} onSearch={() => setSearch(true)} dark={dark} onTheme={toggleTheme} paused={paused} pausing={pause.isPending} onPause={togglePause} />
            <main className="relative min-h-0 flex-1 overflow-y-auto focus:outline-none focus-visible:ring-0" id="main" tabIndex={-1}>
              <motion.div
                key={location.pathname.split('/')[1]}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className={cn(studio ? 'min-h-full p-3 xl:h-full' : 'mx-auto min-h-full max-w-[1760px] p-4 sm:p-5 xl:p-6 2xl:px-8')}
              >
                <Suspense fallback={<PageSkeleton />}>
                  <Outlet />
                </Suspense>
              </motion.div>
            </main>
          </div>
        </div>
        <CommandPalette open={search} onClose={() => setSearch(false)} dark={dark} onTheme={toggleTheme} paused={paused} onPause={togglePause} />
        <Dialog open={help} onClose={() => setHelp(false)} title="Phím tắt" size="sm">
          <dl className="-my-2 divide-y">
            {SHORTCUTS.map(([keys, label]) => (
              <div key={label} className="flex items-center justify-between gap-4 py-3">
                <dt>{label}</dt>
                <dd className="flex gap-1">{keys.map((key) => <Kbd key={key}>{key}</Kbd>)}</dd>
              </div>
            ))}
          </dl>
        </Dialog>
      </QuickActions>
    </MotionConfig>
  )
}

const PageSkeleton = () => (
  <div role="status" aria-label="Đang tải trang">
    <Skeleton className="mb-7 h-9 w-56" />
    <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
    <Skeleton className="h-80 rounded-xl" />
  </div>
)
