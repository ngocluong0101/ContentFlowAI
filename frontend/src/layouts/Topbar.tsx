/** Breadcrumb, search, live status, notifications, theme and creation menu. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { Bell, CalendarPlus, ChevronRight, CircleCheck, FilePenLine, Menu, Moon, Package, Pause, Play, Plus, Search, Sun, TriangleAlert, Unplug, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Wordmark } from '@/components/Brand'
import { SystemHealth } from '@/components/SystemHealth'
import { Button, IconButton } from '@/components/ui/button'
import { Kbd, StatusBadge } from '@/components/ui/display'
import { ActionMenu, Popover, PopoverClose, Tip } from '@/components/ui/overlay'
import { useQuick } from '@/features/quick/QuickActions'
import { useAttention, useChecks, type CheckState } from '@/hooks/system'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { NAV } from '@/layouts/nav'
import type { VideoDetail } from '@/types'

export function Topbar(props: { onMenu: () => void; onSearch: () => void; dark: boolean; onTheme: () => void; paused?: boolean; pausing: boolean; onPause: () => void }) {
  const quick = useQuick()
  const navigate = useNavigate()
  const { paused } = props
  return (
    <header className="app-bar relative z-20 flex h-14 shrink-0 items-center gap-1 border-b bg-sidebar px-2 sm:h-[60px] sm:gap-2 sm:px-5">
      <IconButton id="open-nav" label="Mở menu" icon={Menu} className="lg:hidden" onClick={props.onMenu} />
      <Breadcrumb />
      <button
        type="button"
        onClick={props.onSearch}
        aria-label="Tìm kiếm và lệnh nhanh, Ctrl K"
        className="ml-auto hidden h-9 w-48 shrink-0 items-center gap-2 rounded-lg border bg-canvas px-3 text-support text-muted transition-colors hover:border-line-strong lg:flex xl:w-72"
      >
        <Search size={15} className="text-faint" />
        <span className="flex-1 truncate text-left">Tìm kiếm và lệnh</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <IconButton label="Tìm kiếm" icon={Search} className="ml-auto lg:hidden" onClick={props.onSearch} />
      <Status paused={paused}>
        <div className="grid gap-2 border-t p-3 sm:hidden">
          <Button icon={paused ? Play : Pause} disabled={paused === undefined} loading={props.pausing} onClick={props.onPause}>
            {paused ? 'Tiếp tục đăng bài' : 'Tạm dừng toàn bộ hoạt động đăng'}
          </Button>
          <Button icon={props.dark ? Sun : Moon} onClick={props.onTheme}>
            {props.dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
          </Button>
        </div>
      </Status>
      {paused ? (
        <Tip text="Đang tạm dừng toàn bộ hoạt động đăng. Bài đến giờ sẽ được giữ lại.">
          <Button size="sm" icon={Play} loading={props.pausing} className="hidden sm:inline-flex border-warn/50 bg-warn/10 text-warn hover:border-warn hover:bg-warn/20" onClick={props.onPause} aria-label="Tiếp tục đăng bài">
            <span className="hidden sm:inline">Tiếp tục đăng bài</span>
          </Button>
        </Tip>
      ) : (
        <IconButton label="Tạm dừng toàn bộ hoạt động đăng" icon={Pause} className="hidden sm:inline-flex" loading={props.pausing} disabled={paused === undefined} onClick={props.onPause} />
      )}
      <Notifications />
      <IconButton label={props.dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'} icon={props.dark ? Sun : Moon} className="hidden sm:inline-flex" onClick={props.onTheme} />
      <ActionMenu
        trigger={
          <Button variant="primary" icon={Plus} className="max-sm:w-10 max-sm:px-0" aria-label="Tạo mới">
            <span className="hidden sm:inline">Tạo mới</span>
          </Button>
        }
        items={[
          { label: 'Nhập video', icon: Upload, onSelect: () => void navigate('/library?import=1') },
          { label: 'Soạn nội dung', icon: FilePenLine, onSelect: () => quick.openStudio('Soạn nội dung', 'content') },
          { label: 'Lên lịch đăng', icon: CalendarPlus, onSelect: () => quick.schedule() },
          { label: 'Thêm sản phẩm Affiliate', icon: Package, onSelect: () => void navigate('/affiliate?new=1') },
        ]}
      />
    </header>
  )
}

function Breadcrumb() {
  const { pathname } = useLocation()
  const root = `/${pathname.split('/')[1]}`
  const here = (to: string) => to === root || to === pathname
  const section = NAV.find(({ items }) => items.some((i) => here(i.to)))
  const page = section?.items.find((i) => here(i.to))
  const videoId = root === '/studio' ? Number(pathname.split('/')[2]) : 0
  const video = useQuery({ queryKey: ['video', videoId], queryFn: () => api.get<VideoDetail>(`/videos/${videoId}`), enabled: videoId > 0, retry: false }).data
  if (!section || !page) return <span className="flex-1" />
  const last = 'min-w-0 truncate font-medium text-ink'
  return (
    <nav aria-label="Vị trí hiện tại" className="min-w-0 flex-1 overflow-hidden">
      {!video && <Link to="/" aria-label="ContentFlow AI, về Tổng quan" className="inline-block align-middle sm:hidden"><Wordmark className="text-[15px]" /></Link>}
      <ol className={cn("min-w-0 items-center gap-1.5 text-support text-muted", video ? "flex" : "hidden sm:flex")}>
        <li className={cn('hidden shrink-0 whitespace-nowrap', video ? '2xl:block' : 'xl:block')}>{section.group}</li>
        <ChevronRight size={13} className={cn('hidden shrink-0 text-faint', video ? '2xl:block' : 'xl:block')} aria-hidden />
        {video ? (
          <>
            <li className="hidden shrink-0 sm:block"><Link to={page.to} className="rounded transition-colors hover:text-ink">{t(page.label)}</Link></li>
            <ChevronRight size={13} className="hidden shrink-0 text-faint sm:block" aria-hidden />
            <li className={cn(last, 'max-w-52')} aria-current="page">{video.name}</li>
          </>
        ) : (
          <li className={last} aria-current="page">{t(page.label)}</li>
        )}
      </ol>
    </nav>
  )
}

const DOT: Record<CheckState, string> = { ok: 'bg-good', off: 'border border-muted', problem: 'bg-warn' }

function Status({ children, paused }: { children: ReactNode; paused?: boolean }) {
  const { checks, offline } = useChecks()
  const problems = checks.filter((c) => c.state === 'problem').length
  const shown = checks.filter((c) => c.id === 'worker' || ((c.id === 'facebook' || c.id === 'youtube') && c.state !== 'off'))
  return (
    <Popover
      label="Trạng thái hệ thống"
      className="p-0"
      trigger={
        <button type="button" className="flex h-8 shrink-0 items-center justify-center gap-3 rounded-lg px-2 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-ink" aria-label={paused ? 'Hệ thống, đã tạm dừng đăng bài' : offline ? 'Mất kết nối tới backend' : problems ? `Hệ thống có ${problems} mục cần chú ý` : 'Trạng thái hệ thống'}>
          {offline ? (
            <span className="flex items-center gap-1.5 text-bad"><Unplug size={14} /> <span className="hidden sm:inline">Mất kết nối</span></span>
          ) : (
            <>
              {shown.map((c) => (
                <span key={c.id} className="hidden items-center gap-1.5 2xl:flex">
                  <span className={cn('h-2 w-2 rounded-full', DOT[c.state])} />
                  {c.id === 'worker' ? 'Worker' : c.id === 'youtube' ? 'YouTube' : 'Facebook'}
                </span>
              ))}
              <span className={cn('flex items-center gap-1.5', problems > 0 && 'text-warn')}>
                {paused && <Pause size={15} className="text-warn sm:hidden" />}
                <span className={cn(paused && "hidden sm:inline-flex")}>{problems ? <TriangleAlert size={14} /> : <CircleCheck size={14} className={checks.length ? 'text-good' : ''} />}</span>
                <span className="hidden lg:inline">{problems ? `${problems} cần chú ý` : 'Hệ thống'}</span>
              </span>
            </>
          )}
        </button>
      }
    >
      <p className="border-b px-5 py-3 font-semibold">Trạng thái hệ thống</p>
      {offline && <p className="border-b px-5 py-3 text-support text-bad">Không kết nối được tới backend. Hãy chạy lại script khởi động.</p>}
      <SystemHealth />
      {children}
    </Popover>
  )
}

function Notifications() {
  const { items, hidden } = useAttention()
  return (
    <Popover
      label="Thông báo"
      className="p-0"
      trigger={
        <button type="button" aria-label={items.length ? `Thông báo, ${items.length} mục` : 'Thông báo'} className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink">
          <Bell size={16} />
          {items.length > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-bad px-1 text-center text-micro font-semibold leading-4 tabular-nums text-canvas">{items.length}</span>}
        </button>
      }
    >
      <p className="border-b px-5 py-3 font-semibold">Cần bạn xử lý</p>
      {items.length ? (
        <ul className="divide-y">
          {items.map((item) => (
            <li key={item.id}>
              <PopoverClose asChild>
                <Link to={item.to} className="block px-5 py-3 transition-colors hover:bg-raised">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">{item.title}</span>
                    <StatusBadge status={item.status} className="shrink-0" />
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{item.text}</span>
                </Link>
              </PopoverClose>
            </li>
          ))}
          {hidden > 0 && <li><PopoverClose asChild><Link to="/queue?status=failed,needs_review,missed" className="block px-5 py-3 text-support text-accent-soft hover:underline">Xem thêm {hidden} bài</Link></PopoverClose></li>}
        </ul>
      ) : (
        <p className="flex items-center gap-2.5 px-5 py-6 text-muted"><CircleCheck size={17} className="text-good" /> Không có việc nào đang chờ.</p>
      )}
    </Popover>
  )
}
