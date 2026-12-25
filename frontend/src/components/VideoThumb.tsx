/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Film } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

/** `fit="cover"` fills the frame; the default shows the whole picture. */
export function VideoThumb(props: { id: number | null; has?: boolean; version?: string; fit?: 'cover' | 'contain'; className?: string }) {
  const [broken, setBroken] = useState(false)
  return (
    <span className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-raised', props.className)}>
      {props.id && props.has !== false && !broken ? (
        <img
          src={`/api/videos/${props.id}/thumbnail?v=${encodeURIComponent(props.version ?? '')}`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className={cn('h-full w-full', props.fit === 'cover' ? 'object-cover' : 'object-contain')}
        />
      ) : (
        <Film size={18} className="text-faint" />
      )}
    </span>
  )
}
