/** Several items from a list that may be long. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useState } from 'react'
import { Checkbox, SearchInput } from '@/components/ui/form'
import { fold } from '@/lib/utils'

export function PickMany({ label, items, value, onChange, empty }: { label: string; items: { id: number; name: string }[]; value: number[]; onChange: (ids: number[]) => void; empty: string }) {
  const [search, setSearch] = useState('')
  const shown = items.filter((i) => fold(i.name).includes(fold(search.trim())))
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-support font-medium text-muted">{label} ({value.length} đã chọn)</legend>
      {items.length > 8 && <SearchInput label={`Tìm ${label.toLowerCase()}`} className="mb-2" value={search} onChange={setSearch} />}
      <div className="relative max-h-40 space-y-2 overflow-y-auto rounded-lg border p-3">
        {shown.map((i) => <Checkbox key={i.id} label={i.name} checked={value.includes(i.id)} onChange={(on) => onChange(on ? [...value, i.id] : value.filter((id) => id !== i.id))} />)}
        {!shown.length && <p className="text-support text-muted">{items.length ? 'Không có mục nào khớp.' : empty}</p>}
      </div>
    </fieldset>
  )
}
