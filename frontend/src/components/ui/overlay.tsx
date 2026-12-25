/** Dialogs, confirmation, tooltip and menu. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as Alert from '@radix-ui/react-alert-dialog'
import * as D from '@radix-ui/react-dialog'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as T from '@radix-ui/react-tooltip'
import { X, type LucideIcon } from 'lucide-react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { buttonStyles } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const backdrop = 'fixed inset-0 z-40 bg-black/60 data-[state=open]:animate-in'
const surface =
  'fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border bg-panel shadow-2xl shadow-black/40 focus:outline-none'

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
          <div className="flex items-start gap-4 border-b px-5 py-4">
            <div className="min-w-0 flex-1">
              <D.Title className="text-base font-semibold">{props.title}</D.Title>
              {props.description && (
                <D.Description className="mt-1 text-sm text-muted">{props.description}</D.Description>
              )}
            </div>
            <D.Close className={buttonStyles({ variant: 'ghost', size: 'icon' })} aria-label="Đóng">
              <X size={16} />
            </D.Close>
          </div>
          <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-4">{props.children}</div>
          {props.footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{props.footer}</div>}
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
          <Alert.Content className={cn(surface, 'max-w-md gap-4 p-5')}>
            <Alert.Title className="text-base font-semibold">{options?.title}</Alert.Title>
            <Alert.Description asChild>
              <div className="min-h-0 overflow-y-auto text-sm leading-relaxed text-muted">{options?.body}</div>
            </Alert.Description>
            <div className="flex justify-end gap-2">
              <Alert.Cancel className={buttonStyles()}>Quay lại</Alert.Cancel>
              <Alert.Action
                className={buttonStyles({ variant: options?.danger ? 'danger' : 'primary' })}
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

export function Tip({ text, children, side }: { text: ReactNode; children: ReactNode; side?: 'top' | 'right' }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-[60] max-w-xs animate-in rounded-md border bg-raised px-2.5 py-1.5 text-xs text-ink shadow-lg"
        >
          {text}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
export const TipProvider = T.Provider

export interface MenuItem {
  label: string
  icon?: LucideIcon
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}
export function ActionMenu({ trigger, items }: { trigger: ReactNode; items: (MenuItem | false)[] }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-44 animate-in rounded-md border bg-panel p-1 shadow-xl shadow-black/30"
        >
          {items
            .filter((item): item is MenuItem => item !== false)
            .map((item) => (
              <Menu.Item
                key={item.label}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={cn(
                  'flex cursor-pointer select-none items-center gap-2 rounded px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-raised data-[disabled]:opacity-40',
                  item.danger && 'text-bad',
                )}
              >
                {item.icon && <item.icon size={15} />}
                {item.label}
              </Menu.Item>
            ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
