/** Dialogs, drawer, confirmation, popover, tooltip and menu. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as Alert from '@radix-ui/react-alert-dialog'
import * as D from '@radix-ui/react-dialog'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as P from '@radix-ui/react-popover'
import * as T from '@radix-ui/react-tooltip'
import { X, type LucideIcon } from 'lucide-react'
import { createContext, Fragment, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { buttonStyles } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const backdrop = 'fixed inset-0 z-40 bg-black/55 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in dark:bg-black/65'
const surface =
  'fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-line-strong/50 bg-panel shadow-pop focus:outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in'
const floating = 'z-50 rounded-xl border border-line-strong/50 bg-panel shadow-pop focus:outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in'

export function Dialog(props: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  footer?: ReactNode
  children: ReactNode
}) {
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[props.size ?? 'md']
  return (
    <D.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <D.Portal>
        <D.Overlay className={backdrop} />
        <D.Content className={cn(surface, width)} {...(props.description ? {} : { 'aria-describedby': undefined })}>
          <Heading title={props.title} description={props.description} />
          <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{props.children}</div>
          {props.footer && <div className="flex flex-wrap justify-end gap-2 rounded-b-2xl border-t bg-canvas/40 px-5 py-3 sm:px-6">{props.footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

const Heading = ({ title, description }: { title: string; description?: string }) => (
  <div className="flex items-start gap-4 border-b px-5 py-4 sm:px-6">
    <div className="min-w-0 flex-1">
      <D.Title className="text-section font-semibold [overflow-wrap:anywhere]">{title}</D.Title>
      {description && <D.Description className="mt-1 text-support text-muted">{description}</D.Description>}
    </div>
    <D.Close className={buttonStyles({ variant: 'ghost', size: 'icon' })} aria-label="Đóng">
      <X size={16} />
    </D.Close>
  </div>
)

/** A panel from the right edge, for details that belong to the page behind it. */
export function Drawer(props: { open: boolean; onClose: () => void; title: string; description?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <D.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <D.Portal>
        <D.Overlay className={backdrop} />
        <D.Content
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l bg-panel shadow-pop focus:outline-none data-[state=closed]:animate-slide-out data-[state=open]:animate-slide-in"
          {...(props.description ? {} : { 'aria-describedby': undefined })}
        >
          <Heading title={props.title} description={props.description} />
          <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{props.children}</div>
          {props.footer && <div className="flex flex-wrap gap-2 border-t bg-canvas/40 px-5 py-3 sm:px-6">{props.footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

interface ConfirmOptions {
  title: string
  body: ReactNode
  action: string
  danger?: boolean
}
const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(() => Promise.resolve(false))
export const useConfirm = () => useContext(ConfirmContext)

/** `await confirm({...})` resolves to the user's choice. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const [open, setOpen] = useState(false)
  const resolver = useRef<(value: boolean) => void>(() => {})
  const confirm = useCallback((next: ConfirmOptions) => {
    setOptions(next)
    setOpen(true)
    return new Promise<boolean>((resolve) => (resolver.current = resolve))
  }, [])
  const settle = (value: boolean) => {
    resolver.current(value)
    setOpen(false)
  }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Alert.Root open={open} onOpenChange={(next) => !next && settle(false)}>
        <Alert.Portal>
          <Alert.Overlay className={backdrop} />
          <Alert.Content className={cn(surface, 'max-w-md gap-4 p-6')}>
            <Alert.Title className="text-section font-semibold">{options?.title}</Alert.Title>
            <Alert.Description asChild>
              <div className="min-h-0 overflow-y-auto text-sm leading-relaxed text-muted">{options?.body}</div>
            </Alert.Description>
            <div className="flex justify-end gap-2">
              <Alert.Cancel className={buttonStyles()}>Quay lại</Alert.Cancel>
              <Alert.Action
                className={cn(buttonStyles({ variant: options?.danger ? 'danger' : 'primary' }), options?.danger && 'bg-bad/10')}
                onClick={() => settle(true)}
              >
                {options?.action}
              </Alert.Action>
            </div>
          </Alert.Content>
        </Alert.Portal>
      </Alert.Root>
    </ConfirmContext.Provider>
  )
}

export function Tip({ text, children, side }: { text: ReactNode; children: ReactNode; side?: 'top' | 'right' | 'bottom' }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className="z-[60] max-w-xs rounded-lg border border-line-strong bg-raised px-2.5 py-1.5 text-xs leading-relaxed text-ink shadow-pop data-[state=closed]:animate-fade-out data-[state=delayed-open]:animate-pop-in data-[state=instant-open]:animate-fade-in"
        >
          {text}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
export const TipProvider = T.Provider

export function Popover(props: { trigger: ReactNode; children: ReactNode; label: string; className?: string; align?: 'start' | 'end' | 'center'; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <P.Root open={props.open} onOpenChange={props.onOpenChange}>
      <P.Trigger asChild>{props.trigger}</P.Trigger>
      <P.Portal>
        <P.Content align={props.align ?? 'end'} sideOffset={8} collisionPadding={12} aria-label={props.label} className={cn(floating, 'max-h-[min(36rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto', props.className)}>
          {props.children}
        </P.Content>
      </P.Portal>
    </P.Root>
  )
}
export const PopoverClose = P.Close

export interface MenuItem {
  label: string
  icon?: LucideIcon
  danger?: boolean
  disabled?: boolean
  /** Draws a line above this item. */
  separate?: boolean
  onSelect: () => void
}
export function ActionMenu({ trigger, items }: { trigger: ReactNode; items: (MenuItem | false)[] }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} collisionPadding={8} className={cn(floating, 'min-w-48 p-1.5')}>
          {items
            .filter((item): item is MenuItem => item !== false)
            .map((item, index) => (
              <Fragment key={item.label}>
                {index > 0 && (item.separate || item.danger) && <Menu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />}
                <Menu.Item
                  disabled={item.disabled}
                  onSelect={item.onSelect}
                  className={cn(
                    'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[highlighted]:bg-raised data-[disabled]:opacity-40 [&_svg]:text-muted',
                    item.danger && 'text-bad data-[highlighted]:bg-bad/10 [&_svg]:text-bad',
                  )}
                >
                  {item.icon && <item.icon size={15} />}
                  {item.label}
                </Menu.Item>
              </Fragment>
            ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
