/** Dialogs that can be opened from anywhere: choose a video, schedule posts. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronRight, Upload, Video as VideoIcon } from 'lucide-react'
import { createContext, lazy, Suspense, useContext, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { VideoThumb } from '@/components/VideoThumb'
import { Button } from '@/components/ui/button'
import { EmptyState, RowsSkeleton, StatusBadge } from '@/components/ui/display'
import { SearchInput } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useDebounced } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatDuration } from '@/lib/format'
import type { Paged, Video } from '@/types'

const BulkScheduleDialog = lazy(() => import('@/features/jobs/dialogs').then((m) => ({ default: m.BulkScheduleDialog })))

interface Quick {
  /** Lets the user choose a video, then opens the Studio on the given inspector tab. */
  openStudio: (title: string, panel?: string) => void
  /** `start` is a wall-clock time such as 2026-12-25T20:00. */
  schedule: (start?: string) => void
}
const QuickContext = createContext<Quick>({ openStudio: () => {}, schedule: () => {} })
export const useQuick = () => useContext(QuickContext)

export function QuickActions({ children }: { children: ReactNode }) {
  const [picking, setPicking] = useState<{ title: string; panel?: string } | null>(null)
  const [scheduling, setScheduling] = useState<{ start?: string } | null>(null)
  const value = useMemo<Quick>(() => ({ openStudio: (title, panel) => setPicking({ title, panel }), schedule: (start) => setScheduling({ start }) }), [])
  return (
    <QuickContext.Provider value={value}>
      {children}
      {picking && <VideoPicker {...picking} onClose={() => setPicking(null)} />}
      {scheduling && (
        <Suspense>
          <BulkScheduleDialog start={scheduling.start} onClose={() => setScheduling(null)} />
        </Suspense>
      )}
    </QuickContext.Provider>
  )
}

function VideoPicker({ title, panel, onClose }: { title: string; panel?: string; onClose: () => void }) {
  const [search, setSearch] = useState('')
  const term = useDebounced(search)
  const navigate = useNavigate()
  const videos = useQuery({
    queryKey: ['videos', 'choose', term],
    queryFn: () => api.get<Paged<Video>>('/videos', { search: term, page_size: 30 }),
    placeholderData: keepPreviousData,
  }).data?.items
  const open = (id: number) => {
    onClose()
    void navigate(`/studio/${id}${panel ? `?panel=${panel}` : ''}`)
  }
  return (
    <Dialog open onClose={onClose} title={title} description="Chọn video để mở trong Studio.">
      {videos && !videos.length && !term ? (
        <EmptyState
          icon={VideoIcon}
          title="Thư viện đang trống"
          action={
            <Button asChild variant="primary">
              <Link to="/library?import=1" onClick={onClose}>
                <Upload size={15} /> Nhập video
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <SearchInput label="Tìm video" value={search} onChange={setSearch} />
          {!videos ? (
            <RowsSkeleton rows={4} />
          ) : (
            <ul className="-mx-2 mt-3 space-y-0.5">
              {videos.map((video) => (
                <li key={video.id}>
                  <button type="button" onClick={() => open(video.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-raised">
                    <VideoThumb id={video.id} has={video.has_thumbnail} version={video.updated_at} fit="cover" className="h-12 w-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{video.name}</span>
                      <span className="text-xs tabular-nums text-muted">{formatDuration(video.duration)}</span>
                    </span>
                    <StatusBadge status={video.status} />
                    <ChevronRight size={15} className="text-faint" />
                  </button>
                </li>
              ))}
              {!videos.length && <li className="px-2 py-8 text-center text-muted">Không có video nào khớp.</li>}
            </ul>
          )}
        </>
      )}
    </Dialog>
  )
}
