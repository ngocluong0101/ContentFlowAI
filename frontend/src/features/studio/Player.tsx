/** Preview with crop and subtitle overlays. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useEffect, useState, type RefObject } from 'react'
import { Notice } from '@/components/ui/display'
import type { Segment, SubtitleStyle, VideoDetail } from '@/types'

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}

export function Player(props: {
  video: VideoDetail
  versionId: number
  player: RefObject<HTMLVideoElement>
  crop: CropRect | null
  segments: Segment[]
  style: SubtitleStyle
}) {
  const version = props.video.versions.find((v) => v.id === props.versionId) ?? props.video.versions[0]
  const [failed, setFailed] = useState(false)
  const [time, setTime] = useState(0)
  useEffect(() => setFailed(false), [version.id])
  const line = props.segments.find((s) => time >= s.start && time < s.end)
  const percent = (value: number, total: number) => `${(value / total) * 100}%`
  const { style, crop } = props
  return (
    <div className="flex justify-center rounded-lg bg-black">
      <div className="relative overflow-hidden rounded-lg [container-type:size]" style={{ aspectRatio: `${version.width} / ${version.height}`, width: `min(100%, ${(52 * version.width) / version.height}vh)` }}>
        <video
          key={version.id}
          ref={props.player}
          src={`/api/videos/${props.video.id}/file?version_id=${version.id}`}
          controls
          playsInline
          className="h-full w-full"
          onError={() => setFailed(true)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onSeeked={(e) => setTime(e.currentTarget.currentTime)}
        />
        {crop && (
          <div
            className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_999px_rgb(0_0_0/0.55)]"
            style={{ left: percent(crop.x, version.width), top: percent(crop.y, version.height), width: percent(crop.width, version.width), height: percent(crop.height, version.height) }}
          />
        )}
        {line && (
          <p
            className="pointer-events-none absolute inset-x-[5%] whitespace-pre-wrap text-center leading-tight"
            style={{
              fontFamily: style.font,
              fontWeight: style.bold ? 700 : 400,
              fontSize: `${(style.size / 1920) * 100}cqh`,
              color: style.color,
              WebkitTextStroke: `${(style.outline / 1920) * 200}cqh ${style.outline_color}`,
              paintOrder: 'stroke fill',
              ...(style.position === 'top' ? { top: `${style.margin / 19.2}%` } : style.position === 'bottom' ? { bottom: `${style.margin / 19.2}%` } : { top: '50%', transform: 'translateY(-50%)' }),
            }}
          >
            {line.text}
          </p>
        )}
        {failed && (
          <div className="absolute inset-x-3 top-3 rounded-md bg-panel">
            <Notice tone="warn" title="Trình duyệt không phát được định dạng này">Video vẫn xử lý được bình thường. Tạo phiên bản MP4 để xem trước.</Notice>
          </div>
        )}
      </div>
    </div>
  )
}
