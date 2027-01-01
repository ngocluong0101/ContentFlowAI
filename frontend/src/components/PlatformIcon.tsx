/** Plain letter marks, so no platform's trademark is redrawn. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { cn } from '@/lib/utils'

const MARKS: Record<string, [string, string]> = { facebook: ['f', 'Facebook'], youtube: ['Y', 'YouTube'], instagram: ['I', 'Instagram'], tiktok: ['T', 'TikTok'] }

export function PlatformIcon({ platform, className }: { platform: string; className?: string }) {
  const [letter, name] = MARKS[platform] ?? [platform.slice(0, 1).toUpperCase(), platform]
  return (
    <span role="img" aria-label={name} title={name} className={cn('inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-raised text-micro font-bold leading-none text-muted ring-1 ring-line-strong', platform === 'facebook' && 'bg-[#1b6fe0] text-white ring-0', platform === 'youtube' && 'bg-[#c4001d] text-white ring-0', className)}>
      {letter}
    </span>
  )
}
