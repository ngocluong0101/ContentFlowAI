/** Comments are read live. Nobody is answered without the user reading and confirming that one reply. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { useInfiniteQuery } from '@tanstack/react-query'
import { Check, Copy, Cpu, ExternalLink, MessageCircleQuestion, MessagesSquare, Reply, RotateCcw, Send, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Notice, Panel, RowsSkeleton } from '@/components/ui/display'
import { Chip, Field, SearchInput, Textarea } from '@/components/ui/form'
import { Dialog } from '@/components/ui/overlay'
import { useCapabilities } from '@/features/channels/Overview'
import { PostSelect } from '@/features/channels/Posts'
import { ActionLog, useWrite } from '@/features/channels/useWrite'
import { showError, useAction, useSettings, useZone } from '@/hooks/data'
import { useModels } from '@/hooks/system'
import { api, streamGenerate } from '@/lib/api'
import { copyText, fold } from '@/lib/utils'
import type { Account } from '@/types'
import type { ViewerComment } from '@/types/centers'

interface CommentPage { items: ViewerComment[]; next: string; errors: string[]; scanned_posts: number | null }
const STATE = { open: ['Chưa xử lý', 'warn'], handled: ['Đã xử lý', 'neutral'], replied: ['Đã trả lời', 'good'] } as const

export function Comments({ account }: { account: Account }) {
  const { at } = useZone()
  const [params, setParams] = useSearchParams()
  const post = params.get('post') ?? ''
  const [questions, setQuestions] = useState(false)
  const [open, setOpen] = useState(true)
  const [search, setSearch] = useState('')
  const [replying, setReplying] = useState<ViewerComment | null>(null)
  const query = useInfiniteQuery({
    queryKey: ['comments', account.id, post],
    queryFn: ({ pageParam }) => api.get<CommentPage>(`/channels/${account.id}/comments`, { target_id: post, cursor: pageParam }),
    initialPageParam: '',
    getNextPageParam: (last) => last.next || undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
  const mark = useAction(({ id, state }: { id: string; state: string }) => api.put(`/channels/${account.id}/comments/mark`, { comment_id: id, state }), { refresh: ['comments'] })
  const all = query.data?.pages.flatMap((p) => p.items).filter((c) => !c.is_mine) ?? []
  const wanted = fold(search.trim())
  const shown = all.filter((c) => (!questions || c.is_question) && (!open || c.state === 'open') && fold(c.text).includes(wanted))
  const scanned = query.data?.pages[0].scanned_posts
  const errors = query.data?.pages.flatMap((p) => p.errors) ?? []
  return (
    <>
      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b p-4">
          <div className="w-full sm:w-64"><PostSelect account={account} label="Lọc theo bài" none={account.platform === 'facebook' ? '10 bài gần nhất' : 'Mọi video của kênh'} value={post} onChange={(id) => setParams(id ? { post: id } : {}, { replace: true })} /></div>
          <SearchInput label="Tìm trong bình luận" className="w-full sm:w-52" value={search} onChange={setSearch} />
          <Chip on={questions} icon={MessageCircleQuestion} count={all.filter((c) => c.is_question).length} onClick={() => setQuestions(!questions)}>Câu hỏi</Chip>
          <Chip on={open} count={all.filter((c) => c.state === 'open').length} onClick={() => setOpen(!open)}>Chưa xử lý</Chip>
          <Button className="ml-auto" variant="ghost" icon={RotateCcw} loading={query.isRefetching} onClick={() => void query.refetch()}>Đọc lại</Button>
        </div>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : !query.data ? <RowsSkeleton /> : !shown.length ? (
          <EmptyState icon={MessagesSquare} title={all.length ? 'Không có bình luận nào khớp bộ lọc' : 'Chưa có bình luận'}>{!all.length && scanned === 0 && 'Chưa có bài nào để đọc. Hãy đọc danh sách bài đăng trước.'}</EmptyState>
        ) : (
          <ul className="divide-y">
            {shown.map((c) => (
              <li key={c.id} className="px-5 py-4">
                <p className="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{c.text || '(không có chữ)'}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
                  <Badge tone={STATE[c.state][1]}>{STATE[c.state][0]}</Badge>
                  {c.is_question && <Badge tone="info" icon={MessageCircleQuestion}>Câu hỏi</Badge>}
                  <span>{at(c.created_at)}</span>
                  {c.post_title && <span className="max-w-64 truncate">{c.post_title}</span>}
                  <span className="flex flex-wrap gap-1 sm:ml-auto">
                    {c.link && <Button asChild size="sm" variant="ghost"><a href={c.link} target="_blank" rel="noreferrer">Mở <ExternalLink size={13} /></a></Button>}
                    {c.state === 'open' ? <Button size="sm" variant="ghost" icon={Check} onClick={() => mark.mutate({ id: c.id, state: 'handled' })}>Đánh dấu đã xử lý</Button> : <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => mark.mutate({ id: c.id, state: 'open' })}>Mở lại</Button>}
                    <Button size="sm" icon={Reply} onClick={() => setReplying(c)}>Soạn trả lời</Button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {query.hasNextPage && <div className="flex justify-center border-t p-3"><Button size="sm" variant="ghost" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Đọc thêm</Button></div>}
      </Panel>
      {errors.length > 0 && <Notice tone="warn" title="Có bài không đọc được bình luận">{errors.join(' ')}</Notice>}
      <p className="text-support text-muted">Ứng dụng không lưu bình luận và không hiện người viết. Chỉ trạng thái xử lý được lưu trên máy.</p>
      <ActionLog accountId={account.id} kinds="reply" title="Câu trả lời đã gửi" />
      {replying && <ReplyDialog account={account} comment={replying} onClose={() => setReplying(null)} />}
    </>
  )
}

function ReplyDialog({ account, comment, onClose }: { account: Account; comment: ViewerComment; onClose: () => void }) {
  const settings = useSettings().data?.values
  const models = useModels().data
  const names = models?.models.map((m) => m.name) ?? []
  const model = [settings?.ollama_model ?? '', names[0] ?? ''].find((n) => names.includes(n)) ?? ''
  const allowed = useCapabilities(account.id)?.comments_reply.state !== 'permission' && comment.can_reply
  const { write, busy } = useWrite()
  const [text, setText] = useState('')
  const [running, setRunning] = useState(false)
  const [facts, setFacts] = useState<boolean | null>(null)
  const abort = useRef<AbortController>(undefined)
  useEffect(() => () => abort.current?.abort(), [])
  const build = async () => {
    const r = await api.post<{ prompt: string; has_facts: boolean }>(`/channels/${account.id}/comments/reply-prompt`, { text: comment.text, video_id: comment.video_id })
    setFacts(r.has_facts)
    return r.prompt
  }
  const suggest = async () => {
    const signal = (abort.current = new AbortController()).signal
    setRunning(true)
    setText('')
    try {
      const prompt = await build()
      await streamGenerate({ prompt, model, system: '', temperature: 0.3, json_output: false, video_id: null, template_id: null, keep: false }, (piece) => setText((t) => t + piece), signal)
    } catch (error) {
      if (!signal.aborted) showError(error)
    } finally {
      setRunning(false)
    }
  }
  const send = async () => {
    const ok = await write({ path: `/channels/${account.id}/comments/reply`, body: { comment_id: comment.id, text: text.trim() }, title: `Trả lời với tên “${account.name}”?`, detail: <span className="whitespace-pre-wrap">{text.trim()}</span>, action: 'Gửi trả lời', done: 'Đã gửi trả lời.', refresh: ['comments'] })
    if (ok) onClose()
  }
  return (
    <Dialog open onClose={onClose} title="Soạn trả lời" footer={<><Button icon={Copy} disabled={!text.trim()} onClick={() => void copyText(text.trim(), 'Đã sao chép câu trả lời.')}>Sao chép</Button>{allowed && <Button variant="primary" icon={Send} loading={busy} disabled={!text.trim() || running} onClick={() => void send()}>Gửi trả lời</Button>}</>}>
      <div className="space-y-4">
        <blockquote className="max-h-40 overflow-y-auto whitespace-pre-wrap border-l-2 border-accent pl-3.5 [overflow-wrap:anywhere]">{comment.text}</blockquote>
        <div className="flex flex-wrap gap-2">
          {running ? <Button size="sm" icon={Square} onClick={() => abort.current?.abort()}>Dừng</Button> : <Button size="sm" icon={Cpu} disabled={!model} onClick={() => void suggest()}>{model ? 'Gợi ý bằng AI trên máy' : 'Chưa có AI trên máy'}</Button>}
          <Button size="sm" variant="ghost" icon={Copy} onClick={() => void build().then((p) => copyText(p, 'Đã sao chép prompt.'), showError)}>Sao chép prompt cho AI khác</Button>
        </div>
        {facts === false && <Notice tone="warn">Bài này chưa gắn sản phẩm, nên AI không có thông tin để trả lời về giá hay thông số.</Notice>}
        <Field label="Câu trả lời" hint="Đọc lại giá, thông số và lời hứa trước khi gửi"><Textarea rows={5} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {!allowed && <Notice tone="warn">{comment.can_reply ? 'Tài khoản chưa có quyền trả lời qua ứng dụng.' : 'Nền tảng không cho trả lời trực tiếp bình luận này.'} Hãy sao chép rồi dán trên nền tảng.</Notice>}
      </div>
    </Dialog>
  )
}
