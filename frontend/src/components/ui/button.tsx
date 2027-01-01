/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Tip } from '@/components/ui/overlay'
import { cn } from '@/lib/utils'

export const buttonStyles = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-[background-color,border-color,color,transform] active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent font-semibold text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] hover:bg-accent-hover',
        secondary: 'border border-line-strong/60 bg-panel shadow-card text-ink hover:border-line-strong hover:bg-raised',
        ghost: 'text-muted hover:bg-raised hover:text-ink',
        danger: 'border border-bad/40 text-bad hover:border-bad/60 hover:bg-bad/10',
      },
      size: { md: 'h-9 px-3.5 text-sm', sm: 'h-8 gap-1.5 px-2.5 text-support', icon: 'h-8 w-8' },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

interface Props extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonStyles> {
  asChild?: boolean
  icon?: LucideIcon
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, Props>(
  ({ className, variant, size, asChild, icon: Icon, loading, children, disabled, ...props }, ref) => {
    const classes = cn(buttonStyles({ variant, size }), className)
    if (asChild)
      return (
        <Slot ref={ref} className={classes} {...props}>
          {children}
        </Slot>
      )
    return (
      <button ref={ref} type="button" aria-busy={loading} className={classes} disabled={disabled || loading} {...props}>
        {loading ? <LoaderCircle size={15} className="animate-spin" /> : Icon && <Icon size={15} />}
        {children}
      </button>
    )
  },
)
Button.displayName = 'Button'

/** Icon-only button: the label is both the tooltip and the accessible name. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<Props, 'children'> & { label: string; icon: LucideIcon }>(
  ({ label, variant = 'ghost', size = 'icon', ...props }, ref) => (
    <Tip text={label}>
      <Button ref={ref} variant={variant} size={size} aria-label={label} {...props} />
    </Tip>
  ),
)
IconButton.displayName = 'IconButton'
