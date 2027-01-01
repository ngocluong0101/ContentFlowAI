/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { motion } from 'motion/react'
import type { KeyboardEvent } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { LogoMark, Wordmark } from '@/components/Brand'
import { IconButton } from '@/components/ui/button'
import { Tip } from '@/components/ui/overlay'
import { useAttention } from '@/hooks/system'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { NAV, type NavItem } from '@/layouts/nav'

/** Arrow keys, Home and End move between links; Tab still leaves the menu normally. */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key]
  if (step === undefined) return
  const links = [...event.currentTarget.querySelectorAll<HTMLElement>('a')]
  const at = links.indexOf(document.activeElement as HTMLElement)
  event.preventDefault()
  links[Math.max(0, Math.min(links.length - 1, at + step))]?.focus()
}

export function Sidebar({ collapsed, open, onToggle }: { collapsed: boolean; open: boolean; onToggle: () => void }) {
  const { badges } = useAttention()
  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-sidebar transition-[width,transform,visibility] duration-200 ease-out lg:visible lg:static lg:translate-x-0',
        collapsed && 'lg:w-[68px]',
        open ? 'translate-x-0' : 'invisible -translate-x-full',
      )}
    >
      <Link to="/" className="mx-3 mt-2 flex h-12 shrink-0 items-center gap-2 overflow-hidden rounded-lg px-1.5" aria-label="ContentFlow AI, về Tổng quan">
        <LogoMark />
        <Wordmark className={cn(collapsed && 'lg:hidden')} />
      </Link>
      <nav className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-2 [scrollbar-width:none]" aria-label="Điều hướng chính" onKeyDown={moveFocus}>
        {NAV.map(({ group, items }) => (
          <section key={group} aria-label={group}>
            <p className={cn('px-2.5 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-[0.065em] text-faint', collapsed && 'lg:mx-1 lg:my-3 lg:h-px lg:bg-line lg:p-0 lg:text-[0px]')}>{group}</p>
            <ul className="space-y-0.5">
              {items.map((item) => (
                <li key={item.to}>
                  <Item item={item} collapsed={collapsed} count={badges[item.to] ?? 0} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className="hidden shrink-0 border-t p-3 lg:block">
        <IconButton label={collapsed ? 'Mở thanh bên, phím [' : 'Thu gọn thanh bên, phím ['} icon={collapsed ? PanelLeftOpen : PanelLeftClose} className="w-11" onClick={onToggle} />
      </div>
    </aside>
  )
}

function Item({ item, collapsed, count }: { item: NavItem; collapsed: boolean; count: number }) {
  const label = t(item.label)
  const link = (
    // The wrapper keeps NavLink's className callback away from the tooltip trigger.
    <div>
      <NavLink
        to={item.to}
        end={item.to === '/'}
        aria-label={count ? `${label}, ${count} mục cần xử lý` : label}
        className={({ isActive }) =>
          cn('group relative flex h-11 items-center gap-3 rounded-lg px-[13px] text-sm text-muted lg:h-9 [@media(min-width:1024px)_and_(min-height:840px)]:h-10 transition-colors hover:bg-raised/70 hover:text-ink', isActive && 'bg-accent/10 font-semibold text-accent-soft hover:bg-accent/15')
        }
      >
        {({ isActive }) => (
          <>
            {isActive && <motion.span layoutId="nav-active" transition={{ duration: 0.2, ease: 'easeOut' }} className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent" />}
            <item.icon size={18} strokeWidth={1.8} className={cn('shrink-0 transition-colors', isActive && 'text-accent-soft')} />
            <span className={cn('min-w-0 flex-1 truncate', collapsed && 'lg:hidden')}>{label}</span>
            {count > 0 && (
              <>
                <span className={cn('min-w-5 rounded-md bg-warn/15 px-1.5 text-center text-xs font-semibold leading-5 tabular-nums text-warn', collapsed && 'lg:hidden')}>{count > 99 ? '99+' : count}</span>
                {collapsed && <span className="absolute right-2 top-1.5 hidden h-2 w-2 rounded-full bg-warn ring-2 ring-sidebar lg:block" />}
              </>
            )}
          </>
        )}
      </NavLink>
    </div>
  )
  return collapsed ? <Tip text={count ? `${label} (${count})` : label} side="right">{link}</Tip> : link
}
