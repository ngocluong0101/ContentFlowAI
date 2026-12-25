/** Playback position and film strip for the Studio. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useEffect, useState, type RefObject } from 'react'

/** A kept part of the video, as the user typed it. */
export interface Part {
  start: string
  end: string
}

/**
 * Follows the player on every frame, which `timeupdate` (four times a second) is too coarse for.
 * Use it in small leaf components: they re-render while the video plays.
 */
export function useVideoTime(player: RefObject<HTMLVideoElement>): number {
  const [time, setTime] = useState(0)
  useEffect(() => {
    let frame = 0
    const tick = () => {
      if (player.current) setTime(player.current.currentTime)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [player])
  return time
}

export const FRAMES = 12

/** Reads a few frames for the timeline. An unplayable file simply leaves the strip empty. */
export function useFilmstrip(src: string, duration: number, count = FRAMES): string[] {
  const [frames, setFrames] = useState<string[]>([])
  useEffect(() => {
    setFrames([])
    const video = document.createElement('video')
    const canvas = document.createElement('canvas')
    let stopped = false
    const seek = (time: number) =>
      new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve()
        video.onerror = () => reject(new Error('unplayable'))
        video.currentTime = time
      })
    const run = async () => {
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve
        video.onerror = () => reject(new Error('unplayable'))
      })
      canvas.height = 80
      canvas.width = Math.round((80 * video.videoWidth) / video.videoHeight)
      for (let i = 0; i < count && !stopped; i++) {
        await seek(((i + 0.5) / count) * duration)
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
        const image = canvas.toDataURL('image/jpeg', 0.6)
        if (!stopped) setFrames((list) => [...list, image])
      }
    }
    // Let the main player load first.
    const timer = setTimeout(() => {
      video.muted = true
      video.preload = 'auto'
      video.src = src
      void run().catch(() => undefined).finally(() => video.removeAttribute('src'))
    }, 500)
    return () => {
      stopped = true
      clearTimeout(timer)
      video.onseeked = video.onerror = video.onloadeddata = null
      video.removeAttribute('src')
      video.load()
    }
  }, [src, duration, count])
  return frames
}
