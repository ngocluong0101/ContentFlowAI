/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useSearchParams } from 'react-router-dom'
import { PageHeader, Tabs } from '@/components/ui/display'
import { Niches } from '@/features/research/Niches'
import { References } from '@/features/research/References'

export default function ResearchPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'references' ? 'references' : 'niches'
  return (
    <>
      <PageHeader title="Nghiên cứu nội dung" note="Ghi lại người xem, trụ cột nội dung và điều bạn học được từ người khác." />
      <Tabs value={tab} onChange={(id) => setParams(id === 'niches' ? {} : { tab: id }, { replace: true })} tabs={[
        { id: 'niches', label: 'Ngách', content: <div className="pt-5"><Niches /></div> },
        { id: 'references', label: 'Tài liệu tham khảo', content: <div className="pt-5"><References /></div> },
      ]} />
    </>
  )
}
