/** Text area that marks {{variables}}. A layer behind the text draws the marks, so typing stays native. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { forwardRef, useRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const VARIABLE = /(\{\{\s*[a-zA-Z_]+\s*\}\})/g
const text = 'whitespace-pre-wrap break-words px-3.5 py-3 text-support leading-relaxed [overflow-wrap:anywhere] [scrollbar-gutter:stable]'

/** `known` turns unknown variables red. */
export function Highlighted({ value, known, solid }: { value: string; known?: string[]; solid?: boolean }) {
  return (
    <>
      {value.split(VARIABLE).map((part, index) => {
        if (index % 2 === 0) return part
        const bad = known && !known.includes(part.replace(/[{}\s]/g, ''))
        return (
          <mark key={index} className={cn('rounded bg-accent/25 text-transparent', bad && 'bg-bad/25', solid && (bad ? 'text-bad' : 'text-accent-soft'))}>
            {part}
          </mark>
        )
      })}
    </>
  )
}

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & { value: string; known?: string[] }
export const PromptEditor = forwardRef<HTMLTextAreaElement, Props>(({ className, value, known, ...props }, ref) => {
  const marks = useRef<HTMLPreElement>(null)
  return (
    <div className="relative overflow-hidden rounded-lg border bg-canvas transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25 hover:border-line-strong focus-within:hover:border-accent">
      <pre ref={marks} aria-hidden className={cn(text, 'pointer-events-none absolute inset-0 overflow-y-scroll text-transparent [scrollbar-color:transparent_transparent]')}>
        <Highlighted value={value} known={known} />
        {'\n'}
      </pre>
      <textarea
        ref={ref}
        rows={10}
        spellCheck={false}
        value={value}
        onScroll={(event) => marks.current && (marks.current.scrollTop = event.currentTarget.scrollTop)}
        className={cn(text, 'relative block w-full resize-y overflow-y-scroll bg-transparent text-ink outline-none placeholder:text-faint focus-visible:ring-0 focus-visible:ring-offset-0', className)}
        {...props}
      />
    </div>
  )
})
PromptEditor.displayName = 'PromptEditor'
