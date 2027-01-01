/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { Captions } from '@/features/channels/Captions'
import { Center, type CenterTab } from '@/features/channels/Center'
import { Comments } from '@/features/channels/Comments'
import { Overview } from '@/features/channels/Overview'
import { Playlists } from '@/features/channels/Playlists'
import { Posts } from '@/features/channels/Posts'
import { Reports } from '@/features/channels/Reports'
import { Seo } from '@/features/channels/Seo'
import { Thumbnail } from '@/features/channels/Thumbnail'

const TABS: CenterTab[] = [
  { id: 'channel', label: 'Kênh', render: (a) => <Overview account={a} /> },
  { id: 'posts', label: 'Video', render: (a) => <Posts account={a} /> },
  { id: 'seo', label: 'SEO', render: (a) => <Seo account={a} /> },
  { id: 'thumbnail', label: 'Thumbnail', render: (a) => <Thumbnail account={a} /> },
  { id: 'playlists', label: 'Playlist', render: (a) => <Playlists account={a} /> },
  { id: 'captions', label: 'Phụ đề', render: (a) => <Captions account={a} /> },
  { id: 'comments', label: 'Bình luận', render: (a) => <Comments account={a} /> },
  { id: 'analytics', label: 'Analytics', render: (a) => <Reports account={a} /> },
]

export default function YouTubeCenter() {
  // Preparing text and covers does not need a channel.
  return <Center platform="youtube" title="YouTube" tabs={TABS} offline={{ seo: <Seo />, thumbnail: <Thumbnail /> }} />
}
