/**
 * Research, ideas and planning, then the Facebook and YouTube centers and a campaign. Runs alone or after the
 * other flows. Both platforms are fakes inside the test server.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { call, connectYouTube, importVideo, makeVideo } from './helpers'

interface Idea { id: number; title: string; stage: string; planned_on: string | null; video_id: number | null; script: string }
const shot = async (page: Page, name: string) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: join(process.env.E2E_SHOTS, `${name}.png`), fullPage: true }) }
const errors: string[] = []
test.describe.configure({ mode: 'serial' })
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
})
test.afterEach(() => expect(errors.splice(0)).toEqual([]))

test('write down a niche and a reference', async ({ page }) => {
  await page.goto('/research')
  await page.getByRole('main').getByRole('button', { name: 'Thêm ngách' }).first().click()
  await page.getByLabel('Tên ngách').fill('Đồ bếp nhỏ')
  await page.getByLabel('Trụ cột nội dung').fill('Mẹo nhanh\nSo sánh')
  await page.getByRole('button', { name: 'Lưu ngách' }).click()
  await expect(page.getByRole('heading', { name: 'Đồ bếp nhỏ' })).toBeVisible()
  await page.getByRole('tab', { name: 'Tài liệu tham khảo' }).click()
  await page.getByRole('button', { name: 'Thêm tài liệu' }).click()
  await page.getByLabel('Tên', { exact: true }).fill('Kênh Bếp Xinh')
  await page.getByLabel('Liên kết').fill('javascript:alert(1)')
  await expect(page.getByRole('button', { name: 'Lưu', exact: true })).toBeDisabled()
  await page.getByLabel('Liên kết').fill('https://www.youtube.com/@bepxinh')
  await page.getByLabel('Thẻ', { exact: true }).fill('hook')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Kênh Bếp Xinh' })).toBeVisible()
})

const ideas = async (request: APIRequestContext) => (await call<{ items: Idea[] }>(request, 'GET', '/ideas')).items

test('bring ideas back from an outside AI and plan them', async ({ page, request }) => {
  await page.goto('/ideas')
  await page.getByRole('main').getByRole('button', { name: 'Thêm từ AI' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Prompt')).toHaveValue(/JSON/)
  // A broken answer is explained, not saved.
  await dialog.getByLabel('Câu trả lời của AI').fill('{"ideas": [')
  await dialog.getByRole('button', { name: 'Kiểm tra' }).click()
  await expect(dialog.getByText('Chưa dùng được câu trả lời này')).toBeVisible()
  await dialog.getByLabel('Câu trả lời của AI').fill(JSON.stringify({ ideas: ['Một', 'Hai', 'Ba'].map((n) => ({ title: `Mẹo ${n}`, hook: 'Đừng làm thế này' })) }))
  await dialog.getByRole('button', { name: 'Kiểm tra' }).click()
  await dialog.getByRole('checkbox', { name: 'Mẹo Ba' }).click()
  await shot(page, 'ai-task')
  await dialog.getByRole('button', { name: 'Lưu 2 ý tưởng' }).click()
  await expect(dialog).toBeHidden()
  const board = page.getByRole('group', { name: 'Bảng ý tưởng theo giai đoạn' })
  await expect(board.getByRole('button', { name: /Mẹo Hai/ })).toBeVisible()
  await expect(board.getByRole('button', { name: /Mẹo Ba/ })).toHaveCount(0)

  await board.getByRole('button', { name: /Mẹo Hai/ }).dragTo(board.getByRole('region', { name: 'Kịch bản' }))
  await expect(board.getByRole('region', { name: 'Kịch bản' }).getByRole('button', { name: /Mẹo Hai/ })).toBeVisible()

  await page.getByRole('button', { name: 'Xếp kế hoạch' }).click()
  await dialog.getByRole('button', { name: 'Xếp thử' }).click()
  await dialog.getByRole('button', { name: /^Lưu \d+ ngày/ }).click()
  await expect(dialog).toBeHidden()
  expect((await ideas(request)).filter((i) => i.title.startsWith('Mẹo')).every((i) => i.planned_on)).toBe(true)
  await page.goto('/calendar')
  await expect(page.getByTitle('Ý tưởng: Mẹo Một')).toBeVisible()
  await shot(page, 'calendar-ideas')
})

test('write a script and link a video to an idea', async ({ page, request }) => {
  const board = page.getByRole('group', { name: 'Bảng ý tưởng theo giai đoạn' })
  const dialog = page.getByRole('dialog')
  const videoId = await importVideo(page, request, makeVideo('clip-idea', 880, 40))
  await page.goto('/ideas')
  await board.getByRole('button', { name: /Mẹo Một/ }).click()
  await dialog.getByLabel('Kịch bản').fill('Cảnh một')
  await dialog.getByRole('button', { name: 'Lưu ý tưởng' }).click()
  await board.getByRole('button', { name: /Mẹo Một/ }).click()
  await dialog.getByLabel('Video để gắn').selectOption(String(videoId))
  await shot(page, 'idea')
  await dialog.getByRole('button', { name: 'Gắn video' }).click()
  await expect(dialog).toBeHidden()
  const linked = (await ideas(request)).find((i) => i.title === 'Mẹo Một')!
  expect([linked.video_id, linked.script]).toEqual([videoId, 'Cảnh một'])
  expect((await call<{ hook: string }>(request, 'POST', `/videos/${videoId}/content`)).hook).toBe('Đừng làm thế này')
  await shot(page, 'ideas-board')
})

test('read a Page and answer one comment after confirming', async ({ page, request }) => {
  await call(request, 'POST', '/accounts/facebook/connect', { token: 'EAATestPageToken0123456789abcdWXYZ' })
  await page.goto('/facebook/posts')
  await page.getByRole('main').getByRole('button', { name: /Đọc danh sách|Đọc từ/ }).first().click()
  await expect(page.getByText('Bài cũ 1')).toBeVisible()
  await shot(page, 'facebook-posts')
  await page.goto('/facebook/comments')
  const question = page.getByRole('listitem').filter({ hasText: 'Giá bao nhiêu vậy shop?' })
  await question.getByRole('button', { name: 'Soạn trả lời' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Gửi trả lời' })).toBeDisabled()
  await dialog.getByLabel('Câu trả lời').fill('Bạn xem giá ở link nhé.')
  await dialog.getByRole('button', { name: 'Gửi trả lời' }).click()
  await page.getByRole('alertdialog').or(page.getByRole('dialog').last()).getByRole('button', { name: 'Gửi trả lời' }).click()
  await expect(page.getByText('Câu trả lời đã gửi')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Bạn xem giá ở link nhé.' })).toHaveCount(1)
  await shot(page, 'facebook-comments')
  await page.goto('/facebook/insights')
  await expect(page.getByRole('main').getByText(/30|20/).first()).toBeVisible()
  await shot(page, 'facebook-insights')
})

test('manage a channel: videos, playlist, comments and reports', async ({ page, request }) => {
  const { items } = await call<{ items: { platform: string; status: string }[] }>(request, 'GET', '/accounts')
  const connected = items.some((a) => a.platform === 'youtube' && a.status === 'connected')
  if (!connected) await connectYouTube(page, ['Bình luận và phụ đề', 'Số liệu YouTube Analytics', 'Doanh thu quảng cáo'])
  await page.goto('/youtube/posts')
  await page.getByRole('main').getByRole('button', { name: /Đọc danh sách|Đọc từ/ }).first().click()
  await expect(page.getByText('Video cũ trên kênh').first()).toBeVisible()
  await page.goto('/youtube/playlists')
  await page.getByRole('button', { name: 'Tạo playlist' }).click()
  await page.getByLabel('Tên playlist').fill('Mẹo bếp')
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo playlist' }).click()
  await page.getByRole('alertdialog').or(page.getByRole('dialog').last()).getByRole('button', { name: 'Tạo playlist' }).click()
  await expect(page.getByRole('cell', { name: 'Mẹo bếp' }).first()).toBeVisible()
  await shot(page, 'youtube-playlists')
  await page.goto('/youtube/comments')
  await expect(page.getByText('Mua ở đâu vậy bạn?')).toBeVisible()
  await page.goto('/youtube/analytics')
  await expect(page.getByRole('main').getByText('YouTube Analytics').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  await shot(page, 'youtube-analytics')
})

test('prepare search text, a cover and subtitles, then send each after confirming', async ({ page, request }) => {
  const confirm = (name: string) => page.getByRole('alertdialog').or(page.getByRole('dialog').last()).getByRole('button', { name })
  await page.goto('/youtube/seo')
  await expect(page.getByRole('link', { name: 'SEO và mô tả' })).toBeInViewport()
  await page.getByLabel('Video trong thư viện').selectOption({ label: 'clip-idea' })
  await page.getByRole('textbox', { name: 'Mô tả' }).fill('Ba mẹo nhỏ')
  for (const [n, title] of ['Mở đầu', 'Mẹo một', 'Mẹo hai'].entries()) {
    await page.getByRole('button', { name: 'Thêm chương' }).click()
    await page.getByLabel(`Mốc chương ${n + 1}`).fill(`0:${n}0`)
    await page.getByLabel(`Tên chương ${n + 1}`).fill(title)
  }
  const videoId = (await call<{ items: { id: number; name: string }[] }>(request, 'GET', '/videos')).items.find((v) => v.name === 'clip-idea')!.id
  const saved = async () => Object.values((await call<{ page_overrides: Record<string, { title: string; caption: string }> }>(request, 'POST', `/videos/${videoId}/content`)).page_overrides)[0]
  await shot(page, 'youtube-seo')
  // Saving again after a reload must not add the chapters twice.
  for (const title of ['Mẹo bếp nhanh', 'Mẹo bếp nhanh gọn']) {
    await page.getByLabel('Tiêu đề', { exact: true }).fill(title)
    await page.getByRole('button', { name: 'Lưu cho bài YouTube' }).click()
    await expect.poll(async () => (await saved())?.title).toBe(title)
    expect((await saved()).caption.match(/Mẹo hai/g)).toHaveLength(1)
    await page.reload()
    await expect(page.getByRole('textbox', { name: 'Mô tả' })).toHaveValue('Ba mẹo nhỏ')
  }

  await page.goto('/youtube/thumbnail')
  const remote = await page.getByRole('combobox', { name: 'Video trên kênh' }).getByRole('option', { name: /Video cũ trên kênh/ }).getAttribute('value')
  await page.getByRole('combobox', { name: 'Video trên kênh' }).selectOption(remote)
  await page.getByLabel('Lấy khung hình từ video').selectOption({ label: 'clip-idea' })
  await page.getByLabel('Chữ trên ảnh').fill('Đừng làm thế này')
  await expect(page.getByRole('button', { name: 'Đặt trên YouTube' })).toBeEnabled()
  await shot(page, 'youtube-thumbnail')
  await page.getByRole('button', { name: 'Đặt trên YouTube' }).click()
  await confirm('Đổi thumbnail').click()
  await expect(page.getByRole('cell', { name: 'Đặt thumbnail' })).toBeVisible()

  await page.goto(`/youtube/captions?post=${remote}`)
  await page.getByLabel('Hoặc dán SRT, VTT').fill('1\n00:00:00,000 --> 00:00:01,500\nChào bạn\n')
  await page.getByRole('button', { name: 'Kiểm tra mốc thời gian' }).click()
  await page.getByRole('button', { name: 'Tải phụ đề lên' }).click()
  await confirm('Tải phụ đề lên').click()
  await expect(page.getByRole('cell', { name: 'Tải phụ đề', exact: true })).toBeVisible()
  await shot(page, 'youtube-captions')
})

test('default settings for a channel keep every field', async ({ page, request }) => {
  await page.goto('/youtube/channel')
  await shot(page, 'youtube-channel')
  const find = async () => (await call<{ items: { id: number; platform: string; preferences: { caption_style: string; default_cta: string; youtube: { privacy: string } } }[] }>(request, 'GET', '/accounts')).items.find((a) => a.platform === 'youtube')!
  const { id } = await find()
  await page.goto(`/accounts?edit=${id}`)
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Phong cách caption').fill('Xưng mình')
  await dialog.getByLabel('Hiển thị').selectOption('unlisted')
  await shot(page, 'account-edit')
  await dialog.getByRole('button', { name: /^Lưu/ }).click()
  await expect(dialog).toBeHidden()
  expect((await find()).preferences).toMatchObject({ caption_style: 'Xưng mình', youtube: { privacy: 'unlisted' } })
})

test('a campaign shows its ideas and the steps for each platform', async ({ page }) => {
  await page.goto('/affiliate?tab=campaigns')
  await page.getByRole('main').getByRole('button', { name: 'Thêm chiến dịch' }).first().click()
  await page.getByLabel('Tên chiến dịch').fill('Tết 2027')
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click()
  await page.goto('/ideas')
  await page.getByRole('button', { name: /Mẹo Hai/ }).click()
  await page.getByRole('dialog').getByLabel('Chiến dịch').selectOption({ label: 'Tết 2027' })
  await page.getByRole('button', { name: 'Lưu ý tưởng' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.goto('/affiliate?tab=campaigns')
  await page.getByRole('button', { name: 'Tổng hợp' }).click()
  await expect(page.getByRole('dialog').getByText('Mẹo Hai')).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Bạn làm tay').first()).toBeVisible()
  await shot(page, 'campaign')
})

test('the assistant stores a task result on the video', async ({ page, request }) => {
  const videoId = Math.max(...(await call<{ items: { id: number }[] }>(request, 'GET', '/videos')).items.map((v) => v.id))
  await page.goto(`/assistant?video=${videoId}`)
  await page.getByRole('button', { name: 'Tác vụ' }).click()
  await page.getByLabel('Việc cần AI làm').selectOption('facebook')
  await page.getByLabel('Câu trả lời của AI').fill(JSON.stringify({ caption: 'Caption từ AI', hashtags: ['bep'] }))
  await page.getByRole('button', { name: 'Kiểm tra' }).click()
  await page.getByRole('button', { name: 'Ghi vào nội dung video' }).click()
  await expect.poll(async () => (await call<{ caption: string }>(request, 'POST', `/videos/${videoId}/content`)).caption).toBe('Caption từ AI')
  await shot(page, 'assistant-tasks')
})
