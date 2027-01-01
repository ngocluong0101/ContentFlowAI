/** Upload a table, confirm which column is which, then import. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/display'
import { Checkbox, Field, Select } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useAction, useZone } from '@/hooks/data'
import { api, uploadFile, withQuery } from '@/lib/api'
import { CURRENCY_DECIMALS } from '@/lib/format'
import type { AffiliateMeta, ImportPreview, ImportTarget, RecordStatus, StatusWording } from '@/types'

interface Result {
  created?: number
  added?: number
  updated: number
  skipped_count: number
  skipped: { row: number; reason: string }[]
  unmatched_products?: number
  duplicate_of?: number | null
}
export const RECORD_STATUS: Record<RecordStatus, string> = { pending: 'Chờ xác nhận', completed: 'Đã xác nhận', paid: 'Đã thanh toán', cancelled: 'Đã hủy', unknown: 'Chưa rõ trạng thái' }
const TITLES: Record<ImportTarget, string> = { products: 'Nhập sản phẩm', orders: 'Nhập báo cáo đơn hàng', clicks: 'Nhập báo cáo lượt nhấp' }

export const useAffiliateMeta = () => useQuery({ queryKey: ['affiliate-meta'], queryFn: () => api.get<AffiliateMeta>('/affiliate/meta') }).data

export function ImportTable({ target, onClose }: { target: ImportTarget; onClose: () => void }) {
  const meta = useAffiliateMeta()
  const { at } = useZone()
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [network, setNetwork] = useState('shopee')
  const [currency, setCurrency] = useState('VND')
  const [statuses, setStatuses] = useState<StatusWording[]>([])
  const [update, setUpdate] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const read = useAction((file: File) => uploadFile<ImportPreview>(withQuery('/affiliate/import/preview', { filename: file.name, target }), file), { onDone: (p) => (setPreview(p), setMapping(p.mapping), setStatuses(p.statuses), setResult(null)) })
  const reread = useAction((column: string) => api.post<StatusWording[]>('/affiliate/import/statuses', { upload_id: preview!.upload_id, column }), { onDone: setStatuses })
  const choose = (field: string, column: string) => {
    setMapping((m) => {
      const next = { ...m }
      if (column) next[field] = column
      else delete next[field]
      return next
    })
    if (target !== 'orders' || field !== 'status') return
    if (column) reread.mutate(column)
    else setStatuses([])
  }
  const run = useAction(
    () => {
      const body = { upload_id: preview!.upload_id, mapping, network }
      return target === 'products'
        ? api.post<Result>('/affiliate/products/import', { ...body, update_existing: update })
        : api.post<Result>('/affiliate/reports/import', { ...body, kind: target, filename: preview!.filename, currency, status_map: Object.fromEntries(statuses.map((s) => [s.text, s.status])) })
    },
    { refresh: ['products', 'affiliate-meta', 'affiliate-analytics', 'reports', 'revenue', 'content', 'jobs'], onDone: setResult },
  )
  const fields = meta?.fields[target] ?? {}
  const required = meta?.required[target] ?? []
  const missing = required.filter((f) => !mapping[f])
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={TITLES[target]}
      description="Nhận CSV, Excel (.xlsx) hoặc JSON. Không có gì được lưu cho tới khi bạn xác nhận cột."
      footer={
        result ? <Button variant="primary" onClick={onClose}>Xong</Button> : preview ? (
          <>
            <Button onClick={() => input.current?.click()}>Chọn tệp khác</Button>
            <Button variant="primary" loading={run.isPending} disabled={missing.length > 0 || reread.isPending} onClick={() => run.mutate(undefined)}>Nhập {preview.total} dòng</Button>
          </>
        ) : undefined
      }
    >
      <input ref={input} type="file" hidden accept=".csv,.xlsx,.json" onChange={(e) => (e.target.files?.[0] && read.mutate(e.target.files[0]), (e.target.value = ''))} />
      {result ? (
        <div className="space-y-3">
          {result.duplicate_of ? <Notice title="Tệp này đã được nhập">Không có gì thay đổi. Số liệu vẫn theo các báo cáo đang có.</Notice> : <p>Đã thêm {result.created ?? result.added} dòng, cập nhật {result.updated}, bỏ qua {result.skipped_count}.</p>}
          {Boolean(result.unmatched_products) && <Notice>{result.unmatched_products} dòng chưa khớp với sản phẩm nào trong thư viện. Số liệu vẫn được tính vào tổng.</Notice>}
          {result.skipped.length > 0 && <ul className="max-h-60 overflow-y-auto rounded-lg border text-xs">{result.skipped.map((s) => <li key={s.row} className="border-b px-3 py-1.5 last:border-0">Dòng {s.row}: {s.reason}</li>)}</ul>}
        </div>
      ) : !preview ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-canvas/50 p-10 text-center">
          <FileSpreadsheet size={26} strokeWidth={1.5} className="mx-auto mb-3 text-muted" />
          <Button variant="primary" loading={read.isPending} onClick={() => input.current?.click()}>Chọn tệp</Button>
          {target !== 'products' && <p className="mx-auto mt-4 max-w-md text-support leading-relaxed text-muted">Dùng tệp báo cáo bạn tự tải từ trang Affiliate chính thức. Ứng dụng không đăng nhập hay lấy dữ liệu thay bạn.</p>}
        </div>
      ) : (
        <div className="space-y-5">
          {preview.already_imported && <Notice tone="warn" title="Tệp này đã được nhập">Lần nhập trước lúc {at(preview.already_imported.created_at)}. Nhập lại với cùng lựa chọn sẽ không cộng trùng.</Notice>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nền tảng Affiliate"><Select value={network} onChange={(e) => setNetwork(e.target.value)} options={Object.entries(meta?.networks ?? {})} /></Field>
            {target === 'orders' && <Field label="Loại tiền" hint={mapping.currency ? 'Dùng cho dòng không ghi loại tiền' : undefined}><Select value={currency} onChange={(e) => setCurrency(e.target.value)} options={Object.keys(CURRENCY_DECIMALS).map((c) => [c, c] as [string, string])} /></Field>}
          </div>
          <fieldset>
            <legend className="mb-3 font-semibold">Cột nào chứa thông tin gì?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(fields).map(([field, label]) => (
                <Field key={field} label={`${label}${required.includes(field) ? ' (bắt buộc)' : ''}`}>
                  <Select value={mapping[field] ?? ''} onChange={(e) => choose(field, e.target.value)} options={[['', 'Không có'], ...preview.headers.map((h) => [h, h] as [string, string])]} />
                </Field>
              ))}
            </div>
          </fieldset>
          {statuses.length > 0 && (
            <fieldset>
              <legend className="mb-1 font-semibold">Mỗi trạng thái nghĩa là gì?</legend>
              <p className="mb-3 text-support text-muted">Trạng thái chưa rõ không được tính vào đơn hợp lệ hay hoa hồng.</p>
              <ul className="divide-y rounded-lg border">
                {statuses.map((s, index) => (
                  <li key={s.text} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.text || '(trống)'} <span className="text-support text-muted">{s.count} dòng</span></span>
                    <Select aria-label={`Ý nghĩa của ${s.text || 'ô trống'}`} className="w-48" value={s.status} onChange={(e) => setStatuses(statuses.map((x, i) => (i === index ? { ...x, status: e.target.value as RecordStatus } : x)))} options={Object.entries(RECORD_STATUS)} />
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {missing.length > 0 && <Notice tone="warn">Chọn cột cho: {missing.map((f) => fields[f]).join(', ')}</Notice>}
          {target === 'products' && <Checkbox label="Cập nhật sản phẩm đã có" hint="Khớp theo mã sản phẩm hoặc Affiliate Link. Ô trống trong tệp không xóa dữ liệu cũ. Bỏ chọn thì dòng trùng được bỏ qua." checked={update} onChange={setUpdate} />}
          <div className="overflow-x-auto rounded-lg border">
            <table className="text-xs"><thead className="border-b"><tr>{preview.headers.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 text-left font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y">{preview.sample.map((row, i) => <tr key={i}>{preview.headers.map((h) => <td key={h} className="max-w-52 truncate px-3 py-1.5 text-muted">{row[h]}</td>)}</tr>)}</tbody></table>
          </div>
        </div>
      )}
    </Dialog>
  )
}
