/** Metadata, products, AI, context and publishing for one video. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Download, Eye, FileText, Save, Send, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm, type UseFormReturn } from 'react-hook-form'
import { Link, useBlocker } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { EmptyState, Notice, StatusBadge, Tabs } from '@/components/ui/display'
import { Checkbox, Field, Input, SearchInput, Select, Textarea } from '@/components/ui/form'
import { useConfirm } from '@/components/ui/overlay'
import { AiWorkbench } from '@/features/ai/AiWorkbench'
import { ContextManager } from '@/features/ai/ContextManager'
import { PostPreviews, PublishNowDialog, ScheduleDialog } from '@/features/jobs/dialogs'
import { useAccounts, useAction, useHotkey, useZone } from '@/hooks/data'
import { api } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { downloadUrl, splitList } from '@/lib/utils'
import type { Content, Job, Paged, Product, VideoDetail } from '@/types'

const schema = z.object({
  version_id: z.number(),
  title: z.string().max(300, 'Tối đa 300 ký tự'),
  caption: z.string().max(20000, 'Caption quá dài'),
  description: z.string().max(20000),
  hashtags: z.string(),
  keywords: z.string(),
  hook: z.string().max(2000),
  cta: z.string().max(2000),
  link: z.string().max(1000).refine((v) => !v.trim() || /^https?:\/\//i.test(v.trim()), 'Bắt đầu bằng http:// hoặc https://'),
  topic: z.string().max(500),
  audience: z.string().max(500),
  language: z.string().max(20),
  tone: z.string().max(300),
  extra_content: z.string(),
  custom_instruction: z.string().max(10000),
  notes: z.string(),
  rights_info: z.string().max(5000),
  is_ai_generated: z.boolean(),
  target_account_ids: z.array(z.number()),
  page_overrides: z.record(z.string(), z.object({ title: z.string(), caption: z.string(), hashtags: z.string() })),
  affiliate_placement: z.enum(['none', 'caption', 'comment', 'both']),
  disclosure_text: z.string().max(1000),
  needs_product_tag: z.boolean(),
  needs_paid_partnership: z.boolean(),
  product_ids: z.array(z.number()),
})
type Values = z.infer<typeof schema>

const toValues = (c: Content): Values => ({
  ...(Object.fromEntries(Object.keys(schema.shape).map((key) => [key, c[key as keyof Content]])) as unknown as Values),
  hashtags: c.hashtags.join(' '),
  keywords: c.keywords.join(', '),
  page_overrides: Object.fromEntries(Object.entries(c.page_overrides).map(([id, o]) => [id, { ...o, hashtags: o.hashtags.join(' ') }])),
})
const tags = (text: string) => splitList(text, /[\s,]+/)
const toBody = (v: Values) => ({
  ...v,
  hashtags: tags(v.hashtags),
  keywords: splitList(v.keywords),
  page_overrides: Object.fromEntries(
    Object.entries(v.page_overrides)
      .filter(([, o]) => o.title.trim() || o.caption.trim() || o.hashtags.trim())
      .map(([id, o]) => [id, { ...o, hashtags: tags(o.hashtags) }]),
  ),
})

export function ContentPanel({ video, content }: { video: VideoDetail; content: Content }) {
  const client = useQueryClient()
  const confirm = useConfirm()
  const [tab, setTab] = useState('content')
  const [dialog, setDialog] = useState<'now' | 'schedule' | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(content), mode: 'onChange' })
  const dirty = form.formState.isDirty
  const jobs = useQuery({ queryKey: ['jobs', 'content', content.id], queryFn: () => api.get<Paged<Job>>('/jobs', { content_id: content.id }), refetchInterval: 8000 }).data?.items ?? []

  const seen = useRef(content.updated_at)
  useEffect(() => {
    if (seen.current !== content.updated_at && !form.formState.isDirty) form.reset(toValues(content))
    seen.current = content.updated_at
  }, [content, form])

  const patch = useAction((body: Partial<Content> | ReturnType<typeof toBody>) => api.patch<Content>(`/content/${content.id}`, body), {
    success: 'Đã lưu.',
    refresh: ['videos', 'dashboard', 'jobs', 'products'],
    onDone: (saved) => {
      client.setQueryData(['content', video.id], saved)
      form.reset(toValues(saved))
    },
  })
  const scheduled = jobs.filter((j) => j.status === 'scheduled').length
  const save = async (extra: Partial<Content> = {}): Promise<void> => {
    if (!(await form.trigger())) return setTab('content')
    if (content.status === 'approved') {
      const ok = await confirm({
        title: 'Lưu thay đổi vào nội dung đã duyệt?',
        body: `Nếu thay đổi ảnh hưởng tới bài đăng, bạn cần duyệt lại.${scheduled ? ` ${scheduled} bài đang lên lịch sẽ dừng để chờ bạn kiểm tra.` : ''}`,
        action: 'Lưu thay đổi',
      })
      if (!ok) return
    }
    await patch.mutateAsync({ ...toBody(form.getValues()), ...extra }).catch(() => undefined)
  }
  useHotkey('s', () => void (dirty && !patch.isPending && save()), { ctrl: true })

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    void confirm({ title: 'Rời đi mà không lưu?', body: 'Thay đổi chưa lưu trong nội dung sẽ mất.', action: 'Rời đi', danger: true }).then((ok) => (ok ? blocker.proceed() : blocker.reset()))
  }, [blocker, confirm])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
        <StatusBadge status={content.status} />
        <Button size="sm" variant={dirty ? 'primary' : 'secondary'} icon={Save} disabled={!dirty} loading={patch.isPending} onClick={() => void save()}>{dirty ? 'Lưu' : 'Đã lưu'}</Button>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        className="flex-1"
        tabs={[
          { id: 'content', label: 'Nội dung', content: <ContentFields form={form} /> },
          { id: 'ai', label: 'AI', content: <div className="p-4"><AiWorkbench videoId={video.id} content={content} onApply={save} /></div> },
          { id: 'context', label: 'Ngữ cảnh', content: <div className="p-4"><ContextManager videoId={video.id} /></div> },
          { id: 'products', label: 'Sản phẩm', badge: form.watch('product_ids').length, content: <ProductFields form={form} /> },
          { id: 'publish', label: 'Đăng', badge: jobs.filter((j) => j.status !== 'cancelled').length, content: <PublishFields form={form} content={content} video={video} jobs={jobs} dirty={dirty} onOpen={setDialog} /> },
        ]}
      />
      {dialog === 'now' && <PublishNowDialog content={content} onClose={() => setDialog(null)} />}
      {dialog === 'schedule' && <ScheduleDialog content={content} onClose={() => setDialog(null)} />}
    </div>
  )
}

type FormProps = { form: UseFormReturn<Values> }

function ContentFields({ form }: FormProps) {
  const { register, watch, formState: { errors } } = form
  const caption = watch('caption')
  return (
    <div className="space-y-4 p-4">
      <Field label="Tiêu đề" error={errors.title?.message}><Input {...register('title')} /></Field>
      <Field label="Caption" error={errors.caption?.message} hint={`${caption.length} ký tự`}><Textarea rows={7} {...register('caption')} /></Field>
      <Field label="Hashtag" hint="Cách nhau bằng dấu cách. Dấu # được thêm tự động."><Input {...register('hashtags')} /></Field>
      <Field label="Kêu gọi hành động" hint="Được nối sau caption"><Input {...register('cta')} /></Field>
      <Field label="Liên kết" error={errors.link?.message} hint="Được nối sau caption. Affiliate Link đặt ở thẻ Sản phẩm."><Input type="url" {...register('link')} /></Field>
      <details className="rounded-md border" open>
        <summary className="cursor-pointer px-3 py-2.5 font-medium">Thông tin cho AI</summary>
        <div className="grid gap-4 border-t p-3 sm:grid-cols-2">
          <Field label="Chủ đề" className="sm:col-span-2"><Input {...register('topic')} /></Field>
          <Field label="Đối tượng"><Input {...register('audience')} /></Field>
          <Field label="Giọng điệu"><Input {...register('tone')} /></Field>
          <Field label="Ngôn ngữ"><Input {...register('language')} /></Field>
          <Field label="Từ khóa" hint="Cách nhau bằng dấu phẩy"><Input {...register('keywords')} /></Field>
          <Field label="Yêu cầu riêng" className="sm:col-span-2"><Textarea {...register('custom_instruction')} /></Field>
        </div>
      </details>
      <details className="rounded-md border">
        <summary className="cursor-pointer px-3 py-2.5 font-medium">Mô tả, ghi chú, bản quyền</summary>
        <div className="space-y-4 border-t p-3">
          <Field label="Câu mở đầu"><Textarea rows={2} {...register('hook')} /></Field>
          <Field label="Mô tả dài" hint="Dùng khi xuất tệp để đăng tay, không gửi lên Reels"><Textarea rows={4} {...register('description')} /></Field>
          <Field label="Nội dung khác"><Textarea {...register('extra_content')} /></Field>
          <Field label="Ghi chú riêng" hint="Không bao giờ được đăng"><Textarea {...register('notes')} /></Field>
          <Field label="Nguồn và quyền sử dụng"><Textarea {...register('rights_info')} /></Field>
        </div>
      </details>
      <Controller control={form.control} name="is_ai_generated" render={({ field }) => <Checkbox label="Video có nội dung do AI tạo" hint="Gửi nhãn AI kèm bài khi đăng lên Facebook" checked={field.value} onChange={field.onChange} />} />
    </div>
  )
}

function ProductFields({ form }: FormProps) {
  const [search, setSearch] = useState('')
  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api.get<Paged<Product>>('/affiliate/products', { active: true, page_size: 200 }) }).data?.items
  const chosen = form.watch('product_ids')
  const placement = form.watch('affiliate_placement')
  const tagged = form.watch('needs_product_tag')
  const set = <K extends keyof Values>(name: K, value: Values[K]) => form.setValue(name, value as never, { shouldDirty: true })
  if (products && !products.length && !chosen.length)
    return <EmptyState icon={FileText} title="Chưa có sản phẩm nào" action={<Button asChild><Link to="/affiliate">Mở Affiliate Manager</Link></Button>}>Thêm sản phẩm kèm Affiliate Link của bạn, rồi gắn vào video tại đây.</EmptyState>
  const shown = products?.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="space-y-5 p-4">
      <SearchInput label="Tìm sản phẩm" value={search} onChange={setSearch} />
      <ul className="max-h-64 space-y-2.5 overflow-y-auto">
        {shown?.map((product) => (
          <li key={product.id}>
            <Checkbox
              label={product.name}
              hint={[product.price_vnd != null && formatVnd(product.price_vnd), product.affiliate_url ? '' : 'chưa có Affiliate Link'].filter(Boolean).join(', ')}
              checked={chosen.includes(product.id)}
              onChange={(on) => set('product_ids', on ? [...chosen, product.id] : chosen.filter((id) => id !== product.id))}
            />
          </li>
        ))}
      </ul>
      {chosen.length > 0 && (
        <div className="space-y-4 border-t pt-4">
          <Field label="Đặt Affiliate Link ở">
            <Select {...form.register('affiliate_placement')} options={[['none', 'Không chèn link'], ['caption', 'Caption'], ['comment', 'Bình luận đầu tiên'], ['both', 'Caption và bình luận']]} />
          </Field>
          <Checkbox label="Nhắc tôi tự gắn thẻ sản phẩm" hint="API chính thức cho Reels không có tham số gắn sản phẩm. Sau khi đăng, bài xuất hiện trong Affiliate Manager để bạn gắn tay." checked={tagged} onChange={(on) => set('needs_product_tag', on)} />
          <Checkbox label="Nhắc tôi bật nhãn Hợp tác trả phí" hint="Bật khi thương hiệu trả tiền hoặc tặng sản phẩm cho bài này. Phải bật tay trên Facebook." checked={form.watch('needs_paid_partnership')} onChange={(on) => set('needs_paid_partnership', on)} />
          {(placement !== 'none' || tagged) && <Field label="Thông báo tiếp thị liên kết" hint="Bắt buộc, được đặt trước link. Bỏ trống thì dùng câu trong Cài đặt."><Textarea rows={2} {...form.register('disclosure_text')} /></Field>}
        </div>
      )}
    </div>
  )
}

function PublishFields(props: FormProps & { content: Content; video: VideoDetail; jobs: Job[]; dirty: boolean; onOpen: (dialog: 'now' | 'schedule') => void }) {
  const { form, content, video, jobs, dirty } = props
  const { at } = useZone()
  const client = useQueryClient()
  const accounts = useAccounts().data?.items.filter((a) => a.status !== 'disconnected') ?? []
  const targets = form.watch('target_account_ids')
  const overrides = form.watch('page_overrides')
  const done = (saved: Content) => client.setQueryData(['content', video.id], saved)
  const status = useAction((next: string) => api.post<Content>(`/content/${content.id}/status`, { status: next }), { success: 'Đã đổi trạng thái.', refresh: ['videos', 'dashboard', 'jobs'], onDone: done })
  const approve = useAction(() => api.post<Content>(`/content/${content.id}/approve`, { revision: content.revision }), { success: 'Đã duyệt nội dung.', refresh: ['videos', 'dashboard', 'content'], onDone: done })
  const pack = useAction(() => api.post<{ url: string }>(`/content/${content.id}/export`), { success: 'Đã tạo gói tệp.', onDone: ({ url }) => downloadUrl(url) })
  const approved = content.status === 'approved'
  const blocked = content.issues.some((i) => i.level === 'error')
  const override = (id: number, change: Partial<Values['page_overrides'][string]>) =>
    form.setValue('page_overrides', { ...overrides, [id]: { ...(overrides[id] ?? { title: '', caption: '', hashtags: '' }), ...change } }, { shouldDirty: true })

  return (
    <div className="space-y-5 p-4">
      <Field label="Phiên bản dùng để đăng">
        <Select
          value={form.watch('version_id')}
          onChange={(e) => form.setValue('version_id', Number(e.target.value), { shouldDirty: true })}
          options={video.versions.map((v) => [v.id, `${v.label} (${v.width}×${v.height})`])}
        />
      </Field>
      {accounts.length ? (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-xs font-medium text-muted">Đăng lên Page</legend>
          {accounts.map((account) => (
            <div key={account.id}>
              <Checkbox
                label={account.name}
                hint={account.status === 'error' ? account.last_error : undefined}
                checked={targets.includes(account.id)}
                onChange={(on) => form.setValue('target_account_ids', on ? [...targets, account.id] : targets.filter((id) => id !== account.id), { shouldDirty: true })}
              />
              {targets.includes(account.id) && (
                <details className="ml-6 mt-1.5" open={Boolean(overrides[account.id])}>
                  <summary className="cursor-pointer text-xs text-muted">Nội dung riêng cho Page này</summary>
                  <div className="mt-2 space-y-2">
                    <Input aria-label="Tiêu đề riêng" placeholder="Tiêu đề, bỏ trống để dùng chung" maxLength={300} value={overrides[account.id]?.title ?? ''} onChange={(e) => override(account.id, { title: e.target.value })} />
                    <Textarea aria-label="Caption riêng" placeholder="Caption, bỏ trống để dùng chung" value={overrides[account.id]?.caption ?? ''} onChange={(e) => override(account.id, { caption: e.target.value })} />
                    <Input aria-label="Hashtag riêng" placeholder="Hashtag, bỏ trống để dùng chung" value={overrides[account.id]?.hashtags ?? ''} onChange={(e) => override(account.id, { hashtags: e.target.value })} />
                  </div>
                </details>
              )}
            </div>
          ))}
        </fieldset>
      ) : (
        <Notice title="Chưa kết nối Page nào">Bạn vẫn có thể xuất gói tệp để đăng tay. <Link to="/accounts" className="underline">Kết nối Page</Link></Notice>
      )}

      <section className="space-y-3 border-t pt-4">
        <h3 className="flex items-center gap-2 font-medium"><Eye size={15} /> Xem trước bài đăng</h3>
        {dirty && <Notice tone="warn">Bản xem trước là nội dung đã lưu gần nhất. Lưu để cập nhật.</Notice>}
        <PostPreviews content={content} />
        {content.issues.map((issue) => <Notice key={issue.message} tone={issue.level === 'error' ? 'bad' : 'warn'}>{issue.message}</Notice>)}
      </section>

      <section className="space-y-3 border-t pt-4">
        {approved ? (
          <>
            <p className="text-xs text-muted">Đã duyệt lúc {at(content.snapshot?.created_at)}. Bài đăng dùng đúng bản này.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon={CalendarClock} disabled={dirty || blocked || !content.target_account_ids.length} onClick={() => props.onOpen('schedule')}>Lên lịch</Button>
              <Button icon={Send} disabled={dirty || blocked || !content.target_account_ids.length} onClick={() => props.onOpen('now')}>Đăng ngay</Button>
              <Button variant="ghost" loading={status.isPending} onClick={() => status.mutate('editing')}>Rút duyệt</Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={ShieldCheck} disabled={dirty} loading={approve.isPending} onClick={() => approve.mutate(undefined)}>Duyệt nội dung</Button>
            {content.status !== 'awaiting_approval' && <Button disabled={dirty} loading={status.isPending} onClick={() => status.mutate('awaiting_approval')}>Chuyển chờ duyệt</Button>}
            {content.status !== 'draft' && <Button disabled={dirty} onClick={() => status.mutate('draft')}>Lưu làm nháp</Button>}
          </div>
        )}
        {dirty && <p className="text-xs text-warn">Lưu thay đổi trước khi duyệt hoặc đăng.</p>}
        {approved && blocked && <p className="text-xs text-bad">Phiên bản đang chọn chưa đạt yêu cầu của Facebook Reels.</p>}
        <Button size="sm" icon={Download} disabled={dirty} loading={pack.isPending} onClick={() => pack.mutate(undefined)}>Xuất gói để đăng tay</Button>
      </section>

      {jobs.length > 0 && (
        <section className="border-t pt-4">
          <h3 className="mb-2 font-medium">Bài đã tạo</h3>
          <ul className="divide-y">
            {jobs.map((job) => (
              <li key={job.id}>
                <Link to={`/queue?job=${job.id}`} className="flex items-center justify-between gap-3 py-2 hover:underline">
                  <span className="min-w-0 truncate">{job.page_name}, {at(job.published_at ?? job.scheduled_at)}</span>
                  <StatusBadge status={job.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
