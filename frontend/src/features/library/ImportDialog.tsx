/** Pick files or a folder, review the list, then upload one by one. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CircleX, CopyX, FileVideo, FolderOpen, UploadCloud, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Button, IconButton } from '@/components/ui/button'
import { Notice, Progress } from '@/components/ui/display'
import { Field, Input } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { ApiError, uploadFile, withQuery } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Video } from '@/types'

interface Entry {
  key: string
  file: File
  state: 'waiting' | 'uploading' | 'done' | 'duplicate' | 'failed'
  progress: number
  message: string
}
const VIDEO = /\.(mp4|mov|mkv|webm|avi|m4v|mpg|mpeg|ts|mts|m2ts|wmv|flv|3gp|ogv)$/i

/** `dropped` holds files already released over the page behind the dialog. */
export function ImportDialog({ open, dropped, onClose }: { open: boolean; dropped?: File[]; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [folder, setFolder] = useState('')
  const [skipped, setSkipped] = useState(0)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const directory = useRef<HTMLInputElement | null>(null)
  const abort = useRef<AbortController>(undefined)
  const client = useQueryClient()

  const add = (list: Iterable<File> | null) => {
    const all = Array.from(list ?? [])
    const videos = all.filter((file) => VIDEO.test(file.name) || file.type.startsWith('video/'))
    setSkipped(all.length - videos.length)
    setEntries((current) => {
      const known = new Set(current.map((entry) => entry.key))
      const fresh = videos
        .map((file) => ({ key: `${file.webkitRelativePath || file.name}:${file.size}:${file.lastModified}`, file }))
        .filter(({ key }) => !known.has(key))
      return [...current, ...fresh.map((e) => ({ ...e, state: 'waiting' as const, progress: 0, message: '' }))]
    })
  }
  useEffect(() => {
    if (dropped?.length) add(dropped)
  }, [dropped])
  const update = (key: string, change: Partial<Entry>) =>
    setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)))

  const start = async () => {
    setBusy(true)
    abort.current = new AbortController()
    for (const entry of entries.filter((e) => e.state === 'waiting' || e.state === 'failed')) {
      if (abort.current.signal.aborted) break
      update(entry.key, { state: 'uploading', progress: 0, message: '' })
      try {
        const path = withQuery('/videos/import', { filename: entry.file.name, folder })
        await uploadFile<Video>(path, entry.file, (progress) => update(entry.key, { progress }), abort.current.signal)
        update(entry.key, { state: 'done', message: 'Đã nhập' })
      } catch (error) {
        const known = error instanceof ApiError ? error : null
        update(entry.key, {
          state: known?.code === 'duplicate_video' ? 'duplicate' : known?.code === 'aborted' ? 'waiting' : 'failed',
          message: [known?.message ?? String(error), known?.hint].filter(Boolean).join(' '),
        })
      }
      void client.invalidateQueries({ queryKey: ['videos'] })
    }
    setBusy(false)
    void client.invalidateQueries({ queryKey: ['facets'] })
  }
  const close = () => {
    abort.current?.abort()
    setEntries([])
    setSkipped(0)
    onClose()
  }
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    add(event.dataTransfer.files)
  }
  const count = (state: Entry['state']) => entries.filter((e) => e.state === state).length
  const waiting = entries.filter((e) => e.state === 'waiting' || e.state === 'failed').length

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title="Nhập video"
      description="Tệp gốc trên máy bạn không bị thay đổi. Ứng dụng làm việc trên một bản sao."
      footer={
        <>
          {busy && <Button onClick={() => abort.current?.abort()}>Dừng tải</Button>}
          <Button variant="primary" loading={busy} disabled={!waiting} onClick={() => void start()}>
            {waiting ? `Nhập ${waiting} video` : 'Nhập video'}
          </Button>
        </>
      }
    >
      <div
        onDragOver={(event) => (event.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn('rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors', over ? 'border-accent bg-accent/10' : 'border-line-strong bg-canvas/50')}
      >
        <UploadCloud size={30} strokeWidth={1.5} className={cn('mx-auto mb-3 transition-colors', over ? 'text-accent-soft' : 'text-muted')} />
        <p className="text-base font-medium">{over ? 'Thả để thêm vào danh sách' : 'Kéo video vào đây'}</p>
        <p className="mt-1 text-xs text-muted">MP4, MOV, MKV, WEBM và các định dạng FFmpeg đọc được</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={() => files.current?.click()}>Chọn tệp</Button>
          <Button icon={FolderOpen} onClick={() => directory.current?.click()}>
            Chọn thư mục
          </Button>
        </div>
        <input ref={files} type="file" multiple accept="video/*,.mkv" hidden onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
        <input
          ref={(node) => {
            directory.current = node
            node?.setAttribute('webkitdirectory', '')
          }}
          type="file"
          hidden
          onChange={(e) => (add(e.target.files), (e.target.value = ''))}
        />
      </div>
      {skipped > 0 && <p className="mt-2 text-xs text-muted">Đã bỏ qua {skipped} tệp không phải video.</p>}
      {entries.length > 0 && (
        <>
          <Field label="Thư mục trong thư viện (tùy chọn)" className="mt-4 max-w-sm">
            <Input value={folder} maxLength={200} onChange={(e) => setFolder(e.target.value)} disabled={busy} />
          </Field>
          <p className="mt-5 text-support text-muted" role="status">
            {entries.length} tệp{count('done') > 0 && `, đã nhập ${count('done')}`}{count('duplicate') > 0 && `, ${count('duplicate')} đã có sẵn`}{count('failed') > 0 && `, ${count('failed')} lỗi`}
          </p>
          <ul className="mt-2 divide-y rounded-lg border">
            {entries.map((entry) => (
              <li key={entry.key} className="flex items-center gap-3 px-3.5 py-2.5">
                <StateIcon state={entry.state} />
                <div className="min-w-0 flex-1">
                  <p className="truncate">{entry.file.webkitRelativePath || entry.file.name}</p>
                  {entry.state === 'uploading' ? (
                    <Progress value={entry.progress} label={`Tải ${entry.file.name}`} />
                  ) : (
                    <p
                      className={cn(
                        'text-xs text-muted',
                        entry.state === 'failed' && 'text-bad',
                        entry.state === 'duplicate' && 'text-warn',
                        entry.state === 'done' && 'text-good',
                      )}
                    >
                      {entry.message || formatBytes(entry.file.size)}
                    </p>
                  )}
                </div>
                {!busy && (
                  <IconButton label="Bỏ khỏi danh sách" icon={X} onClick={() => setEntries((c) => c.filter((e) => e.key !== entry.key))} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-4">
        <Notice>Chỉ nhập video bạn sở hữu hoặc có quyền sử dụng.</Notice>
      </div>
    </Dialog>
  )
}

function StateIcon({ state }: { state: Entry['state'] }) {
  if (state === 'done') return <CircleCheck size={18} className="shrink-0 text-good" />
  if (state === 'failed') return <CircleX size={18} className="shrink-0 text-bad" />
  if (state === 'duplicate') return <CopyX size={18} className="shrink-0 text-warn" />
  return <FileVideo size={18} className={cn('shrink-0 text-muted', state === 'uploading' && 'text-accent-soft')} />
}
