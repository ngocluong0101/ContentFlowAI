/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Film } from 'lucide-react'
import { cn } from '@/lib/utils'

export function VideoThumb(props: { id: number; has: boolean; version?: string; className?: string }) {
  return (
    <div className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded bg-raised', props.className)}>
      {props.has ? (
        <img
          src={`/api/videos/${props.id}/thumbnail?v=${encodeURIComponent(props.version ?? '')}`}
          alt=""
          loading="lazy"
          className="h-full w-full object-contain"
        />
      ) : (
        <Film size={18} className="text-muted" />
      )}
    </div>
  )
}
