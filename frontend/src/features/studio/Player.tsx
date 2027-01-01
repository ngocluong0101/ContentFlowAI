/** Preview with crop and subtitle overlays, and its own controls. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Frame, Gauge, Maximize, Minimize, Pause, Play, StepBack, StepForward, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { IconButton } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Tip } from '@/components/ui/overlay'
import { useVideoTime } from '@/features/studio/time'
import { useStored } from '@/hooks/data'
import { formatClock } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Segment, SubtitleStyle, VideoDetail } from '@/types'

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

const SPEEDS = [1, 1.5, 2, 0.5]

export function Player(props: {
  video: VideoDetail
  versionId: number
  player: RefObject<HTMLVideoElement>
  crop: CropRect | null
  segments: Segment[]
  style: SubtitleStyle
}) {
  const { player, crop } = props
  const version = props.video.versions.find((v) => v.id === props.versionId) ?? props.video.versions[0]
  const frame = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [safe, setSafe] = useStored<boolean>('studio-safe-zone', false)
  const [full, setFull] = useState(false)
  useEffect(() => {
    setFailed(false)
    setPlaying(false)
  }, [version.id])
  useEffect(() => {
    if (!player.current) return
    player.current.muted = muted
    player.current.playbackRate = speed
  }, [player, muted, speed, version.id])
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === frame.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])

  const toggle = () => player.current && void (player.current.paused ? player.current.play().catch(() => undefined) : player.current.pause())
  const step = (direction: number) => {
    if (!player.current) return
    player.current.pause()
    player.current.currentTime = Math.max(0, Math.min(version.duration, player.current.currentTime + direction / (version.fps || 30)))
  }
  const fullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen())
  const percent = (value: number, total: number) => `${(value / total) * 100}%`
  const ratio = version.width / version.height
  const shown = crop ?? { x: 0, y: 0, width: version.width, height: version.height }
  const vertical = shown.width / shown.height < 0.7
  const area = { left: percent(shown.x, version.width), top: percent(shown.y, version.height), width: percent(shown.width, version.width), height: percent(shown.height, version.height) }
  return (
    <div ref={frame} className="flex h-full min-h-0 flex-col bg-black">
      <div className="flex min-h-0 flex-1 items-center justify-center p-3 [container-type:size]">
        <div className="relative overflow-hidden rounded-lg [container-type:size]" style={{ aspectRatio: ratio, width: `min(100cqw, ${100 * ratio}cqh)` }}>
          <video
            key={version.id}
            ref={player}
            src={`/api/videos/${props.video.id}/file?version_id=${version.id}`}
            preload="metadata"
            playsInline
            aria-label={`Xem trước ${version.label}`}
            className="h-full w-full cursor-pointer bg-black"
            onClick={toggle}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setFailed(true)}
          />
          {crop && (
            <div
              className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_999px_rgb(0_0_0/0.6)]"
              style={{ left: percent(crop.x, version.width), top: percent(crop.y, version.height), width: percent(crop.width, version.width), height: percent(crop.height, version.height) }}
            />
          )}
          {safe && vertical && <SafeZone box={area} />}
          <SubtitleLine player={player} segments={props.segments} style={props.style} />
          {failed && (
            <div className="absolute inset-x-3 top-3 rounded-lg bg-panel text-ink">
              <Notice tone="warn" title="Trình duyệt không phát được định dạng này">Video vẫn xử lý được bình thường. Tạo phiên bản MP4 để xem trước.</Notice>
            </div>
          )}
        </div>
      </div>
      <div className="shrink-0 [container-type:inline-size]">
      <div className="flex items-center gap-1 border-t border-white/10 bg-[#0e1017] px-2 py-1.5 text-white [&_button:hover]:bg-white/10 [&_button:hover]:text-white [&_button]:text-white/75">
        <IconButton label={playing ? 'Dừng' : 'Phát'} icon={playing ? Pause : Play} onClick={toggle} />
        <IconButton label="Lùi một khung hình" icon={StepBack} className="[@container(max-width:420px)]:hidden" onClick={() => step(-1)} />
        <IconButton label="Tới một khung hình" icon={StepForward} className="[@container(max-width:420px)]:hidden" onClick={() => step(1)} />
        <TimeLabel player={player} duration={version.duration} />
        <span className="flex-1" />
        <Tip text="Tốc độ phát">
          <button type="button" aria-label={`Tốc độ phát ${speed}x`} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} className={cn('flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium tabular-nums transition-colors', speed !== 1 && '!text-info')}>
            <Gauge size={15} /> {speed}x
          </button>
        </Tip>
        {vertical && <IconButton label={safe ? 'Ẩn vùng an toàn' : 'Hiện vùng an toàn (ước lượng)'} icon={Frame} aria-pressed={safe} className={cn(safe && '!text-info')} onClick={() => setSafe(!safe)} />}
        <IconButton label={muted ? 'Bật tiếng' : 'Tắt tiếng'} icon={muted || !version.audio_codec ? VolumeX : Volume2} disabled={!version.audio_codec} onClick={() => setMuted(!muted)} />
        <IconButton label={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'} icon={full ? Minimize : Maximize} onClick={fullscreen} />
      </div>
      </div>
    </div>
  )
}

/** Where apps usually put their own buttons and captions. An estimate: every app and phone differs. */
const SafeZone = ({ box }: { box: React.CSSProperties }) => (
  <div aria-hidden className="pointer-events-none absolute" style={box}>
    <div className="absolute inset-x-[6%] bottom-[35%] top-[14%] rounded border border-dashed border-white/80 shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" />
  </div>
)

function TimeLabel({ player, duration }: { player: RefObject<HTMLVideoElement>; duration: number }) {
  const time = useVideoTime(player)
  return (
    <span className="whitespace-nowrap px-1.5 text-xs tabular-nums text-white/60">
      <span className="font-medium text-white">{formatClock(time)}</span><span className="[@container(max-width:330px)]:hidden"> / {formatClock(duration)}</span>
    </span>
  )
}

function SubtitleLine({ player, segments, style }: { player: RefObject<HTMLVideoElement>; segments: Segment[]; style: SubtitleStyle }) {
  const time = useVideoTime(player)
  const line = segments.find((s) => time >= s.start && time < s.end)
  if (!line) return null
  return (
    <p
      className="pointer-events-none absolute inset-x-[5%] whitespace-pre-wrap text-center leading-tight"
      style={{
        fontFamily: style.font,
        fontWeight: style.bold ? 700 : 400,
        fontSize: `${(style.size / 1920) * 100}cqh`,
        color: style.color,
        ...(style.background ? {} : { WebkitTextStroke: `${(style.outline / 1920) * 200}cqh ${style.outline_color}` }),
        paintOrder: 'stroke fill',
        ...(style.position === 'top' ? { top: `${style.margin / 19.2}%` } : style.position === 'bottom' ? { bottom: `${style.margin / 19.2}%` } : { top: '50%', transform: 'translateY(-50%)' }),
      }}
    >
      {style.background ? <span style={{ background: style.background_color, padding: `${(style.outline / 1920) * 100}cqh`, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{line.text}</span> : line.text}
    </p>
  )
}
