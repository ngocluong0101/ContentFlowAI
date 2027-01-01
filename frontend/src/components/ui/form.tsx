/** Form controls. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as C from '@radix-ui/react-checkbox'
import * as S from '@radix-ui/react-switch'
import { Check, Minus, Search, X, type LucideIcon } from 'lucide-react'
import {
  forwardRef,
  useId,
  useRef,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  cloneElement,
} from 'react'
import { Tip } from '@/components/ui/overlay'
import { cn } from '@/lib/utils'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn('field h-9', className)} {...props} />,
)
Input.displayName = 'Input'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} rows={3} className={cn('field', className)} {...props} />,
)
Textarea.displayName = 'Textarea'

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { options: [value: string | number, label: string, disabled?: boolean][] }
export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ className, options, ...props }, ref) => (
  <select ref={ref} className={cn('field h-9 py-0', className)} {...props}>
    {options.map(([value, label, disabled]) => (
      <option key={value} value={value} disabled={disabled}>
        {label}
      </option>
    ))}
  </select>
))
Select.displayName = 'Select'

/** Label, control, hint and error, wired together for screen readers. */
export function Field(props: {
  label: string
  hint?: ReactNode
  error?: string
  className?: string
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>
}) {
  const id = useId()
  const note = props.error ?? props.hint
  return (
    <div className={cn('space-y-1.5', props.className)}>
      <label htmlFor={id} className="block text-support font-medium text-muted">
        {props.label}
      </label>
      {cloneElement(props.children, {
        id,
        'aria-describedby': note ? `${id}-note` : undefined,
        'aria-invalid': props.error ? true : undefined,
      })}
      {note && (
        <p id={`${id}-note`} className={cn('text-xs leading-relaxed', props.error ? 'text-bad' : 'text-muted')}>
          {note}
        </p>
      )}
    </div>
  )
}

export function Checkbox(props: {
  checked: boolean | 'indeterminate'
  onChange: (checked: boolean) => void
  label: string
  hideLabel?: boolean
  hint?: ReactNode
  disabled?: boolean
  className?: string
}) {
  const id = useId()
  return (
    <div className={cn('flex items-start gap-2.5', props.className)}>
      <C.Root
        id={id}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={(value) => props.onChange(value === true)}
        aria-label={props.hideLabel ? props.label : undefined}
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-muted/60 bg-canvas transition-colors hover:border-accent data-[state=checked]:border-accent data-[state=indeterminate]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:bg-accent disabled:opacity-50"
      >
        <C.Indicator className="text-accent-ink">
          {props.checked === 'indeterminate' ? <Minus size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />}
        </C.Indicator>
      </C.Root>
      {!props.hideLabel && (
        <label htmlFor={id} className="min-w-0 cursor-pointer text-sm leading-5">
          {props.label}
          {props.hint && <span className="mt-0.5 block text-xs text-muted">{props.hint}</span>}
        </label>
      )}
    </div>
  )
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="cursor-pointer text-sm">
        {props.label}
        {props.hint && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{props.hint}</span>}
      </label>
      <S.Root
        id={id}
        checked={props.checked}
        onCheckedChange={props.onChange}
        className="mt-0.5 h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-accent"
      >
        <S.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </S.Root>
    </div>
  )
}

export function SearchInput(props: { value: string; onChange: (value: string) => void; label: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className={cn('relative min-w-0', props.className)}>
      <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
      <input
        ref={input}
        type="search"
        data-search
        aria-label={props.label}
        placeholder={props.label}
        onKeyDown={(event) => event.key === 'Escape' && props.value && (event.stopPropagation(), props.onChange(''))}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className="field h-9 pl-8 pr-9 [&::-webkit-search-cancel-button]:hidden"
      />
      {props.value && (
        <button type="button" aria-label="Xóa tìm kiếm" className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink"
          onClick={() => { props.onChange(''); input.current?.focus() }}>
          <X size={15} />
        </button>
      )}
    </div>
  )
}

/** A filter that is on or off, with the number of matches when known. */
export function Chip({ on, count, icon: Icon, onClick, children }: { on: boolean; count?: number; icon?: LucideIcon; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn('inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border bg-panel px-2.5 text-support text-muted transition-colors hover:border-line-strong hover:text-ink', on && 'border-accent bg-accent/15 font-medium text-accent-soft hover:border-accent hover:text-accent-soft')}
    >
      {Icon && <Icon size={14} />}
      {children}
      {count !== undefined && <span className={cn('tabular-nums', !on && 'text-muted')}>{count}</span>}
    </button>
  )
}

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  /** Shows only the icon; the label stays as the accessible name. */
  iconOnly?: boolean
}
/** A small set of views where every choice stays visible. */
export function Segmented<T extends string>(props: { value: T; onChange: (value: T) => void; options: SegmentOption<T>[]; label: string; className?: string }) {
  return (
    <div role="group" aria-label={props.label} className={cn('inline-flex h-11 max-w-full shrink-0 overflow-x-auto sm:h-9 items-center rounded-lg border bg-canvas p-0.5', props.className)}>
      {props.options.map(({ value, label, icon: Icon, iconOnly }) => {
        const on = value === props.value
        const button = (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            aria-label={iconOnly ? label : undefined}
            onClick={() => props.onChange(value)}
            className={cn('flex h-full flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-support text-muted transition-colors hover:text-ink', on && 'bg-raised font-medium text-ink shadow-card ring-1 ring-line-strong/60')}
          >
            {Icon && <Icon size={15} />}
            {!iconOnly && label}
          </button>
        )
        return iconOnly ? <Tip key={value} text={label}>{button}</Tip> : button
      })}
    </div>
  )
}
