/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Center, type CenterTab } from '@/features/channels/Center'
import { Comments } from '@/features/channels/Comments'
import { Insights } from '@/features/channels/Insights'
import { Overview } from '@/features/channels/Overview'
import { Posts } from '@/features/channels/Posts'

const TABS: CenterTab[] = [
  { id: 'page', label: 'Page', render: (a) => <Overview account={a} /> },
  { id: 'posts', label: 'Bài đăng', render: (a) => <Posts account={a} /> },
  { id: 'comments', label: 'Bình luận', render: (a) => <Comments account={a} /> },
  { id: 'insights', label: 'Insights', render: (a) => <Insights account={a} /> },
]

export default function FacebookCenter() {
  return <Center platform="facebook" title="Facebook" tabs={TABS} />
}
