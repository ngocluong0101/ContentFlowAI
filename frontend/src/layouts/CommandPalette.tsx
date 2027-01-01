/** Ctrl + K: jump to a page, run an action, or find a video, product or prompt. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as D from '@radix-ui/react-dialog'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarPlus, CornerDownLeft, FilePenLine, Moon, Package, Pause, Play, PlugZap, Search, ShoppingBag, Sun, TextQuote, Upload, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { VideoThumb } from '@/components/VideoThumb'
import { Kbd } from '@/components/ui/display'
import { useQuick } from '@/features/quick/QuickActions'
import { useDebounced } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { statusInfo } from '@/lib/labels'
import { cn, fold } from '@/lib/utils'
import { NAV } from '@/layouts/nav'
import type { Paged, Product, Prompt, Video } from '@/types'

interface Command {
  id: string
  group: string
  label: string
  note?: string
  icon?: LucideIcon
  visual?: ReactNode
  run: () => void
}

export function CommandPalette(props: { open: boolean; onClose: () => void; dark: boolean; onTheme: () => void; paused?: boolean; onPause: () => void }) {
  return (
    <D.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/55 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <D.Content aria-describedby={undefined} className="fixed left-1/2 top-[5dvh] z-50 flex max-h-[85dvh] sm:top-[12dvh] sm:max-h-[70dvh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-line-strong/60 bg-panel shadow-pop focus:outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in">
          <D.Title className="sr-only">Tìm kiếm và lệnh nhanh</D.Title>
          <Body {...props} />
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function Body({ onClose, dark, onTheme, paused, onPause }: Parameters<typeof CommandPalette>[0]) {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const navigate = useNavigate()
  const quick = useQuick()
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const term = useDebounced(text.trim(), 180)
  const enabled = term.length > 0
  const videos = useQuery({ queryKey: ['videos', 'command', term], queryFn: () => api.get<Paged<Video>>('/videos', { search: term, page_size: 6 }), enabled, placeholderData: keepPreviousData }).data?.items
  const products = useQuery({ queryKey: ['products', 'command', term], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { search: term, page_size: 4 }), enabled, placeholderData: keepPreviousData }).data?.items
  const prompts = useQuery({ queryKey: ['prompts', 'command', term], queryFn: () => api.get<Prompt[]>('/prompts', { search: term }), enabled, placeholderData: keepPreviousData }).data

  const items = useMemo<Command[]>(() => {
    const go = (to: string) => () => void navigate(to)
    const actions: Command[] = [
      { id: 'import', label: 'Nhập video', icon: Upload, run: go('/library?import=1') },
      { id: 'write', label: 'Soạn nội dung cho video', icon: FilePenLine, run: () => quick.openStudio('Soạn nội dung', 'content') },
      { id: 'schedule', label: 'Lên lịch đăng', icon: CalendarPlus, run: () => quick.schedule() },
      { id: 'product', label: 'Thêm sản phẩm Affiliate', icon: Package, run: go('/affiliate?new=1') },
      { id: 'connect', label: 'Kết nối Facebook Page', icon: PlugZap, run: go('/accounts?connect=1') },
      { id: 'connect-youtube', label: 'Kết nối kênh YouTube', icon: PlugZap, run: go('/accounts?connect=youtube') },
      { id: 'pause', label: paused ? 'Tiếp tục đăng bài' : 'Tạm dừng toàn bộ hoạt động đăng', icon: paused ? Play : Pause, run: onPause },
      { id: 'theme', label: dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối', icon: dark ? Sun : Moon, run: onTheme },
    ].map((a) => ({ ...a, group: 'Lệnh' }))
    const pages: Command[] = NAV.flatMap(({ items: links }) => links.map((n) => ({ id: n.to, group: 'Trang', label: n.label, icon: n.icon, run: go(n.to) })))
    const wanted = fold(text.trim())
    const local = [...actions, ...pages].filter((c) => fold(c.label).includes(wanted))
    if (!enabled) return local
    return [
      ...local,
      ...(videos ?? []).map((v) => ({ id: `v${v.id}`, group: 'Video', label: v.name, note: statusInfo(v.status).label, visual: <VideoThumb id={v.id} has={v.has_thumbnail} version={v.updated_at} fit="cover" className="h-8 w-6 rounded" />, run: go(`/studio/${v.id}`) })),
      ...(products ?? []).map((p) => ({ id: `p${p.id}`, group: 'Sản phẩm', label: p.name, note: formatVnd(p.price_vnd), icon: ShoppingBag, run: go(`/affiliate?product=${p.id}`) })),
      ...(prompts ?? []).slice(0, 5).map((p) => ({ id: `t${p.id}`, group: 'Prompt', label: p.name, icon: TextQuote, run: go(`/prompts?prompt=${p.id}`) })),
    ]
  }, [text, enabled, videos, products, prompts, paused, dark, navigate, quick, onPause, onTheme])

  const current = Math.min(index, items.length - 1)
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [current])
  const run = (command: Command | undefined) => {
    if (!command) return
    onClose()
    command.run()
  }
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') setIndex((current + 1) % Math.max(1, items.length))
    else if (event.key === 'ArrowUp') setIndex((current - 1 + items.length) % Math.max(1, items.length))
    else if (event.key === 'Enter' && !event.nativeEvent.isComposing) run(items[current])
    else return
    event.preventDefault()
  }
  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        <Search size={17} className="shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={items[current] ? `${id}-${current}` : undefined}
          aria-label="Tìm kiếm"
          placeholder="Tìm video, sản phẩm, prompt hoặc lệnh"
          value={text}
          onChange={(event) => (setText(event.target.value), setIndex(0))}
          onKeyDown={keys}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        <Kbd>Esc</Kbd>
      </div>
      <div ref={list} id={`${id}-list`} role="listbox" aria-label="Kết quả" className="relative min-h-0 flex-1 overflow-y-auto p-2">
        {items.map((item, i) => (
          <div key={item.id}>
            {items[i - 1]?.group !== item.group && <p className="px-2.5 pb-1 pt-2.5 text-xs font-medium text-muted" role="presentation">{item.group}</p>}
            <div
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === current}
              onMouseMove={() => setIndex(i)}
              onClick={() => run(item)}
              className={cn('flex h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5', i === current && 'bg-raised')}
            >
              {item.visual ?? (item.icon && <item.icon size={17} strokeWidth={1.8} className="mx-0.5 shrink-0 text-muted" />)}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.note && <span className="shrink-0 text-xs text-muted">{item.note}</span>}
              {i === current && <CornerDownLeft size={14} className="shrink-0 text-muted" />}
            </div>
          </div>
        ))}
        {!items.length && <p className="px-4 py-10 text-center text-muted">Không tìm thấy “{text}”.</p>}
      </div>
    </>
  )
}
