/** Affiliate centre: products, campaigns, performance, reports and manual steps. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useQuery } from '@tanstack/react-query'
import { FileUp, Megaphone, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageHeader, Panel, Tabs } from '@/components/ui/display'
import { Campaigns } from '@/features/affiliate/Campaigns'
import { ImportTable } from '@/features/affiliate/ImportTable'
import { ManualTasks } from '@/features/affiliate/ManualTasks'
import { Performance, Reports } from '@/features/affiliate/Performance'
import { Products } from '@/features/affiliate/Products'
import { useSettings } from '@/hooks/data'
import { api } from '@/lib/api'
import { TrackingLinks } from '@/features/affiliate/TrackingLinks'
import type { ImportTarget, ManualTask } from '@/types'

export default function AffiliatePage() {
  const [params, setParams] = useSearchParams()
  const [importing, setImporting] = useState<ImportTarget | null>(null)
  const tasks = useQuery({ queryKey: ['manual-tasks', false], queryFn: () => api.get<ManualTask[]>('/affiliate/manual-tasks'), refetchInterval: 30_000 }).data
  const settings = useSettings().data?.values
  const disclosure = settings?.affiliate_disclosure
  const go = (tab: string) => setParams({ tab }, { replace: true })
  return (
    <>
      <PageHeader
        title="Affiliate Manager"
        note={
          settings && (
            <span className="inline-flex items-start gap-1.5">
              <Megaphone size={15} className="mt-1 shrink-0" />
              <span>{disclosure ? <>Bài có gắn sản phẩm mở đầu bằng: “{disclosure}”</> : 'Chưa đặt thông báo tiếp thị liên kết mặc định.'} <Link to="/settings#affiliate" className="text-accent-soft hover:underline">Đổi</Link></span>
            </span>
          )
        }
        actions={
          <>
            <Button icon={FileUp} onClick={() => setImporting('orders')}>Nhập báo cáo</Button>
            <Button variant="primary" icon={Plus} onClick={() => setParams({ tab: 'products', new: '1' })}>Thêm sản phẩm</Button>
          </>
        }
      />
      <Panel flush>
        <Tabs
          value={params.get('tab') ?? 'products'}
          onChange={go}
          tabs={[
            { id: 'products', label: 'Sản phẩm', content: <Products onImport={() => setImporting('products')} /> },
            { id: 'campaigns', label: 'Chiến dịch', badge: settings?.affiliate_campaigns?.length, content: <Campaigns onImport={() => setImporting('orders')} /> },
            { id: 'links', label: 'Link theo dõi', content: <TrackingLinks /> },
            { id: 'performance', label: 'Hiệu quả', content: <Performance onImport={() => go('reports')} /> },
            { id: 'reports', label: 'Báo cáo', content: <Reports onImport={setImporting} /> },
            { id: 'manual', label: 'Việc làm tay', badge: tasks?.length, content: <ManualTasks /> },
          ]}
        />
      </Panel>
      {importing && <ImportTable target={importing} onClose={() => setImporting(null)} />}
    </>
  )
}
