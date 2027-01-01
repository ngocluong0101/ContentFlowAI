/** Every write to a Page or channel: confirm, send once, and say plainly when the result is unknown. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Panel, StatusBadge, Table, Td, Th } from '@/components/ui/display'
import { useConfirm } from '@/components/ui/overlay'
import { showError, useZone } from '@/hooks/data'
import { api, ApiError } from '@/lib/api'
import type { PlatformAction } from '@/types/centers'

interface Write {
  path: string
  body: Record<string, unknown>
  title: string
  detail: ReactNode
  action: string
  done: string
  refresh?: string[]
}

export function useWrite() {
  const confirm = useConfirm()
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  /** Resolves to true only when the platform confirmed the change. */
  const write = async ({ path, body, title, detail, action, done, refresh = [] }: Write): Promise<boolean> => {
    if (!(await confirm({ title, body: detail, action }))) return false
    setBusy(true)
    try {
      const send = (checked: boolean) => api.post<PlatformAction>(path, { ...body, confirm: true, ...(checked && { checked }) })
      let result: PlatformAction
      try {
        result = await send(false)
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'outcome_unknown') throw error
        const again = await confirm({ title: 'Lần gửi trước chưa rõ kết quả', body: 'Hãy mở nền tảng để xem thao tác trước đã có chưa. Chỉ gửi lại khi chắc chắn là chưa có, nếu không sẽ bị trùng.', action: 'Tôi đã kiểm tra, gửi lại' })
        if (!again) return false
        result = await send(true)
      }
      if (result.status === 'succeeded') toast.success(done)
      else if (result.status === 'unknown') toast.warning('Chưa rõ nền tảng đã nhận hay chưa.', { description: 'Hãy kiểm tra trên nền tảng trước khi gửi lại.', duration: 10_000 })
      else toast.error('Nền tảng từ chối.', { description: result.error, duration: 10_000 })
      return result.status === 'succeeded'
    } catch (error) {
      showError(error)
      return false
    } finally {
      setBusy(false)
      for (const key of ['channel-actions', ...refresh]) void client.invalidateQueries({ queryKey: [key] })
    }
  }
  return { write, busy }
}

const KINDS: Record<string, string> = { reply: 'Trả lời bình luận', playlist_create: 'Tạo playlist', playlist_add: 'Thêm vào playlist', caption: 'Tải phụ đề', thumbnail: 'Đặt thumbnail' }
const about = ({ params }: PlatformAction) => String(params.text ?? params.title ?? params.playlist_title ?? params.language ?? '')

/** What was sent to the platform and what it answered. */
export function ActionLog({ accountId, kinds = '', title = 'Thao tác đã gửi' }: { accountId: number; kinds?: string; title?: string }) {
  const { at } = useZone()
  const rows = useQuery({ queryKey: ['channel-actions', accountId, kinds], queryFn: () => api.get<PlatformAction[]>(`/channels/${accountId}/actions`, { kind: kinds }) }).data
  if (!rows?.length) return null
  return (
    <Panel title={title} flush>
      <Table head={<><Th>Thao tác</Th><Th>Nội dung</Th><Th>Kết quả</Th><Th right>Lúc</Th></>}>
        {rows.slice(0, 20).map((row) => (
          <tr key={row.id}>
            <Td className="whitespace-nowrap">{KINDS[row.kind] ?? row.kind}</Td>
            <Td className="min-w-52"><span className="line-clamp-2 [overflow-wrap:anywhere]">{about(row) || row.target_id}</span>{row.error && <span className="mt-0.5 block text-xs text-muted [overflow-wrap:anywhere]">{row.error}</span>}</Td>
            <Td><StatusBadge status={row.status} /></Td>
            <Td right className="whitespace-nowrap text-muted">{at(row.created_at)}</Td>
          </tr>
        ))}
      </Table>
    </Panel>
  )
}
