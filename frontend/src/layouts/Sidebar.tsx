/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { PlatformIcon } from '@/components/PlatformIcon'
import { LogoMark, Wordmark } from '@/components/Brand'
import { IconButton } from '@/components/ui/button'
import { Tip } from '@/components/ui/overlay'
import { useStored } from '@/hooks/data'
import { useAttention } from '@/hooks/system'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { NAV, type NavGroup, type NavItem } from '@/layouts/nav'

/** Arrow keys, Home and End move between links; Tab still leaves the menu normally. */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key]
  if (step === undefined) return
  const links = [...event.currentTarget.querySelectorAll<HTMLElement>('a, button:enabled')].filter((el) => el.getClientRects().length)
  const at = links.indexOf(document.activeElement as HTMLElement)
  event.preventDefault()
  links[Math.max(0, Math.min(links.length - 1, at + step))]?.focus()
}

export function Sidebar({ collapsed, open, onToggle }: { collapsed: boolean; open: boolean; onToggle: () => void }) {
  const { badges } = useAttention()
  const { pathname } = useLocation()
  const [folded, setFolded] = useState<string[]>([])
  const nav = useRef<HTMLElement>(null)
  // The list is taller than most screens, so keep the current page's link in view.
  // Braces matter: newer Chrome returns a promise here, and React would call it as a cleanup.
  useEffect(() => {
    nav.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' })
  }, [pathname, collapsed])
  const current = NAV.find(({ items }) => items.some(({ to }) => pathname === to || pathname.startsWith(to + '/')))
  useEffect(() => {
    if (current) setFolded((old) => old.filter((name) => name !== current.group))
  }, [current])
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
      <nav ref={nav} className="relative min-h-0 flex-1 scroll-pb-4 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-1" aria-label="Điều hướng chính" onKeyDown={moveFocus}>
        {NAV.map((section) => section.platform ? <PlatformGroup key={section.group} section={section} platform={section.platform} collapsed={collapsed} /> : (
          <section key={section.group} aria-label={section.group}>
            <button type="button" aria-expanded={!folded.includes(section.group)}
              className={cn('group flex w-full items-center justify-between px-2.5 pb-1.5 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint hover:text-ink', collapsed && 'lg:hidden')}
              onClick={() => setFolded((old) => old.includes(section.group) ? old.filter((name) => name !== section.group) : [...old, section.group])}>
              {section.group}
              <ChevronDown size={13} className={cn('transition-transform', folded.includes(section.group) && '-rotate-90')} />
            </button>
            <ul className={cn('space-y-0.5', folded.includes(section.group) && 'hidden', collapsed && 'lg:mt-2 lg:block lg:border-t lg:pt-2')}>
              {section.items.map((item) => (
                <li key={item.to}>
                  <Item item={item} collapsed={collapsed} count={badges[item.to] ?? 0} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className="hidden shrink-0 border-t p-2 lg:block">
        <IconButton label={collapsed ? 'Mở thanh bên, phím [' : 'Thu gọn thanh bên, phím ['} icon={collapsed ? PanelLeftOpen : PanelLeftClose} className="w-11" onClick={onToggle} />
      </div>
    </aside>
  )
}

/** Eight links of one platform would push the rest away, so the group folds and remembers it. */
function PlatformGroup({ section, platform, collapsed }: { section: NavGroup; platform: string; collapsed: boolean }) {
  const inside = useLocation().pathname.startsWith(`/${platform}`)
  const [open, setOpen] = useStored<boolean>(`nav-${platform}`, false)
  const shown = open || inside
  const id = `nav-${platform}`
  return (
    <section aria-label={section.group} className="mt-1.5">
      <button
        type="button"
        aria-expanded={shown}
        aria-controls={id}
        disabled={inside}
        onClick={() => setOpen(!open)}
        className={cn('flex h-9 w-full items-center gap-3 rounded-lg px-[13px] text-sm font-semibold transition-colors enabled:hover:bg-raised/70', collapsed && 'lg:hidden')}
      >
        <PlatformIcon platform={platform} className="h-[18px] w-[18px]" />
        <span className="flex-1 text-left">{section.group}</span>
        {!inside && <ChevronDown size={15} className={cn('text-muted transition-transform', shown && 'rotate-180')} />}
      </button>
      {collapsed && (
        <Tip text={section.group} side="right">
          <Link to={section.items[0].to} aria-label={section.group} className={cn('hidden h-10 items-center rounded-lg px-[13px] transition-colors hover:bg-raised/70 lg:flex', inside && 'bg-accent/10')}>
            <PlatformIcon platform={platform} className="h-[18px] w-[18px]" />
          </Link>
        </Tip>
      )}
      {shown && (
        <ul id={id} className={cn('mt-0.5 space-y-0.5', collapsed && 'lg:hidden')}>
          {section.items.map((item) => <li key={item.to}><Item item={item} collapsed={false} count={0} /></li>)}
        </ul>
      )}
    </section>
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
          cn('group relative flex h-11 items-center gap-2.5 rounded-lg px-[12px] text-support lg:h-8 [@media(min-width:1024px)_and_(min-height:920px)]:h-9', isActive ? 'nav-selected font-semibold' : 'text-muted transition-colors hover:bg-raised/70 hover:text-ink')
        }
      >
        {({ isActive }) => (
          <>
            <item.icon size={17} strokeWidth={1.8} className="shrink-0" />
            <span className={cn('min-w-0 flex-1 truncate', collapsed && 'lg:hidden')}>{label}</span>
            {count > 0 && (
              <>
                <span className={cn('min-w-5 rounded-md bg-warn/15 px-1.5 text-center text-xs font-semibold leading-5 tabular-nums text-warn', isActive && 'bg-white/20 text-accent-ink', collapsed && 'lg:hidden')}>{count > 99 ? '99+' : count}</span>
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
