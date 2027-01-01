/** What was done in a period, and content experiments. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useSearchParams } from 'react-router-dom'
import { PageHeader, Panel, Tabs } from '@/components/ui/display'
import { Experiments } from '@/features/operations/Experiments'
import { Report } from '@/features/operations/Report'

export default function OperationsPage() {
  const [params, setParams] = useSearchParams()
  return (
    <>
      <PageHeader title="Báo cáo và thử nghiệm" />
      <Panel flush>
        <Tabs value={params.get('tab') === 'experiments' ? 'experiments' : 'report'} onChange={(tab) => setParams(tab === 'report' ? {} : { tab }, { replace: true })}
          tabs={[{ id: 'report', label: 'Báo cáo vận hành', content: <Report /> }, { id: 'experiments', label: 'Thử nghiệm nội dung', content: <Experiments /> }]} />
      </Panel>
    </>
  )
}
