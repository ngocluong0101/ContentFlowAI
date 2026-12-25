/**
 * The mark: a "C" ring holding a play button whose output flows to a node, for content, video and workflow.
 * Drawn with theme tokens, so it needs no separate light and dark files.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8 shrink-0', className)} aria-hidden>
      <path d="M21 6.6a11 11 0 1 0 0 18.8" fill="none" stroke="rgb(var(--accent))" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M11.2 11.7a1.1 1.1 0 0 1 1.67-.94l7 4.3a1.1 1.1 0 0 1 0 1.88l-7 4.3a1.1 1.1 0 0 1-1.67-.94z" fill="rgb(var(--ink))" />
      <circle cx="28" cy="16" r="2.8" fill="rgb(var(--info))" />
    </svg>
  )
}

export const Wordmark = ({ className }: { className?: string }) => (
  <span className={cn('whitespace-nowrap text-base font-semibold tracking-[-0.02em]', className)}>
    ContentFlow <span className="font-medium text-accent-soft">AI</span>
  </span>
)
