/**
 * One video to a Facebook Page and a YouTube channel. Both are fakes inside the test server, and the Google
 * consent page is answered by the browser test, so nothing leaves the machine.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { call, importVideo, makeVideo } from './helpers'

const CLIENT = JSON.stringify({ installed: { client_id: '123-abc.apps.googleusercontent.com', client_secret: 'GOCSPX-testsecret0123' } })
interface Account { id: number; platform: string; name: string }
interface Job { id: number; platform: string; status: string; remote_video_id: string | null }

const errors: string[] = []
let videoId = 0
test.describe.configure({ mode: 'serial' })
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
})
test.afterEach(() => expect(errors.splice(0)).toEqual([]))

test('connect a channel after confirming it', async ({ page, context }) => {
  await context.route('https://accounts.google.com/**', (route) => {
    const sent = new URL(route.request().url()).searchParams
    const back = `${sent.get('redirect_uri')}/?state=${sent.get('state')}&code=4/testcode`
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` })
  })
  await page.goto('/accounts?connect=youtube')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Hoặc dán nội dung tệp').fill(CLIENT)
  await dialog.getByRole('button', { name: 'Lưu và tiếp tục' }).click()
  await dialog.getByLabel('Cho phép đổi và hủy lịch đã đặt trên YouTube').click()
  await dialog.getByRole('button', { name: 'Mở trang cấp quyền của Google' }).click()
  await expect(dialog.getByText('@kenhthu')).toBeVisible()
  await dialog.getByRole('button', { name: 'Đúng kênh này' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Kênh Thử' })).toBeVisible()
  await expect(page.getByText('Hạn mức YouTube API hôm nay')).toBeVisible()
})

test('approve one video for both platforms and schedule them separately', async ({ page, request }) => {
  await call(request, 'POST', '/accounts/facebook/connect', { token: 'EAATestPageToken0123456789abcdWXYZ' })
  videoId = await importVideo(page, request, makeVideo('clip-b', 660))
  const draft = await call<{ id: number }>(request, 'POST', `/videos/${videoId}/content`)
  const { items } = await call<{ items: Account[] }>(request, 'GET', '/accounts')
  const facebook = items.find((a) => a.platform === 'facebook')!
  await call(request, 'PATCH', `/content/${draft.id}`, { title: 'Bài hai nền tảng', caption: 'Nội dung chung', target_account_ids: [facebook.id] })

  await page.goto(`/studio/${videoId}`)
  await page.getByRole('tab', { name: 'Xuất bản' }).click()
  const panel = page.getByRole('tabpanel', { name: 'Xuất bản' })
  await panel.getByRole('checkbox', { name: 'Kênh Thử' }).click()
  await panel.getByLabel('Tiêu đề trên YouTube').fill('Tiêu đề cho Shorts')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  // The user has to answer YouTube's question about children before approval.
  await panel.getByRole('button', { name: 'Duyệt nội dung' }).click()
  await expect(panel.getByRole('button', { name: 'Rút duyệt' })).toBeHidden()
  await panel.getByLabel('Video có dành cho trẻ em không?').selectOption('false')
  await panel.getByLabel('Hiển thị').selectOption('public')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(panel.getByText('Tiêu đề cho Shorts')).toBeVisible()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: join(process.env.E2E_SHOTS, 'youtube-form.png') })
  await panel.getByRole('button', { name: 'Duyệt nội dung' }).click()
  await panel.getByRole('button', { name: 'Lên lịch', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'YouTube tự đăng' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByText(/đạt \d+ mục kiểm tra/)).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Lên lịch cho 2 nơi' }).click()
  await expect(dialog).toBeHidden()

  const state = async () => Object.fromEntries((await call<{ items: Job[] }>(request, 'GET', `/jobs?content_id=${draft.id}`)).items.map((j) => [j.platform, j.status]))
  // YouTube holds its own schedule already; Facebook still waits for this machine.
  await expect.poll(state, { timeout: 40_000, intervals: [1000] }).toEqual({ facebook: 'scheduled', youtube: 'remote_scheduled' })
})

test('cancel the schedule on YouTube without touching Facebook', async ({ page, request }) => {
  await page.goto('/queue?platform=youtube')
  await page.getByRole('button', { name: 'Tiêu đề cho Shorts' }).or(page.getByRole('button', { name: 'Bài hai nền tảng' })).first().click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByText(/YouTube giữ lịch công khai lúc/)).toBeVisible()
  await drawer.getByRole('button', { name: 'Hủy lịch trên YouTube' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Hủy lịch' }).click()
  await expect(drawer.getByText('Đã tải lên, riêng tư')).toBeVisible()
  const { items } = await call<{ items: Job[] }>(request, 'GET', '/jobs?status=scheduled')
  expect(items.map((j) => j.platform)).toContain('facebook')
  const history = await call<{ items: { platform: string; visibility: string }[] }>(request, 'GET', '/publishing/history?platform=youtube')
  expect(history.items.map((h) => h.visibility)).toEqual(['private'])
})

test('YouTube numbers are shown raw, apart from Facebook', async ({ page }) => {
  await page.goto('/analytics')
  await page.getByLabel('Nền tảng').selectOption('youtube')
  await page.getByRole('button', { name: 'Cập nhật số liệu' }).click()
  await expect(page.getByRole('row', { name: /Kênh Thử/ }).getByRole('cell', { name: '12', exact: true })).toBeVisible()
  await expect(page.getByText('Tỷ lệ tương tác')).toHaveCount(0)
})

test('record a post made by hand', async ({ page }) => {
  await page.goto('/history')
  await page.getByRole('button', { name: 'Ghi nhận bài đăng tay' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Liên kết bài đăng').fill('https://www.tiktok.com/@kenh/video/7300000000000000000')
  await dialog.getByLabel('Tiêu đề').fill('Bài TikTok đăng tay')
  await dialog.getByRole('button', { name: 'Lưu' }).click()
  await expect(dialog).toBeHidden()
  const row = page.getByRole('listitem').filter({ hasText: 'Bài TikTok đăng tay' })
  await expect(row.getByText('Đăng tay', { exact: true })).toBeVisible()
})
