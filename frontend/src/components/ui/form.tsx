/** Form controls. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import * as C from '@radix-ui/react-checkbox'
import * as S from '@radix-ui/react-switch'
import { Check, Search } from 'lucide-react'
import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  cloneElement,
} from 'react'
import { cn } from '@/lib/utils'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn('field h-9', className)} {...props} />,
)
Input.displayName = 'Input'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} rows={3} className={cn('field', className)} {...props} />,
)
Textarea.displayName = 'Textarea'

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { options: [value: string | number, label: string][] }
export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ className, options, ...props }, ref) => (
  <select ref={ref} className={cn('field h-9 py-0', className)} {...props}>
    {options.map(([value, label]) => (
      <option key={value} value={value}>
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
      <label htmlFor={id} className="block text-xs font-medium text-muted">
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
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-muted/60 bg-canvas transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:opacity-50"
      >
        <C.Indicator className="text-accent-ink">
          <Check size={12} strokeWidth={3} />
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
        className="mt-0.5 h-5 w-9 shrink-0 rounded-full bg-muted/40 transition-colors data-[state=checked]:bg-accent"
      >
        <S.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-white transition-transform data-[state=checked]:translate-x-[18px]" />
      </S.Root>
    </div>
  )
}

export function SearchInput(props: { value: string; onChange: (value: string) => void; label: string; className?: string }) {
  return (
    <div className={cn('relative', props.className)}>
      <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
      <input
        type="search"
        data-search
        aria-label={props.label}
        placeholder={props.label}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className="field h-9 pl-8"
      />
    </div>
  )
}
