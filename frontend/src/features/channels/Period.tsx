/** Date range for live reports. Both platforms file days under their own clock, so these are plain dates. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useState } from 'react'
import { Field, Input, Segmented } from '@/components/ui/form'
import { useZone } from '@/hooks/data'
import { addDays, toWall } from '@/lib/time'

export function usePeriod() {
  const { zone } = useZone()
  const today = toWall(new Date(), zone)
  const back = (days: number) => addDays(today, -days).slice(0, 10)
  const [days, setDays] = useState('28')
  const [custom, setCustom] = useState({ since: back(28), until: back(1) })
  const range = days === 'custom' ? custom : { since: back(Number(days)), until: back(1) }
  const valid = Boolean(range.since && range.until && range.since <= range.until)
  const picker = (
    <>
      <Segmented label="Khoảng thời gian" value={days} onChange={setDays} options={[{ value: '7', label: '7 ngày' }, { value: '28', label: '28 ngày' }, { value: '90', label: '90 ngày' }, { value: 'custom', label: 'Tùy chọn' }]} />
      {days === 'custom' && <div className="flex gap-2"><Field label="Từ ngày"><Input type="date" value={custom.since} onChange={(e) => setCustom({ ...custom, since: e.target.value })} /></Field><Field label="Đến ngày"><Input type="date" value={custom.until} onChange={(e) => setCustom({ ...custom, until: e.target.value })} /></Field></div>}
    </>
  )
  return { range, valid, picker }
}
export const shortDay = (date: string) => date.slice(5, 10).split('-').reverse().join('/')
