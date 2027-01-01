/**
 * The main paths in a real browser. Facebook is a fake inside the test server; nothing leaves the machine.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const PAGE_TOKEN = 'EAATestPageToken0123456789abcdWXYZ'
const HEADER = 'Mã đơn hàng,Trạng thái,Thời gian đặt hàng,Hoa hồng,Sub ID'
const FIRST = [HEADER, 'D1,Đang chờ,10/01/2026,10.000,vid-a', 'D2,Hoàn thành,11/01/2026,20.000,khac'].join('\n')
const SECOND = [HEADER, 'D1,Hoàn thành,10/01/2026,12.000,vid-a', 'D3,Duyệt đợt 2,12/01/2026,30.000,vid-a'].join('\n')

const errors: string[] = []
test.describe.configure({ mode: 'serial' })
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
})
test.afterEach(() => expect(errors.splice(0)).toEqual([]))

function makeVideo(): string {
  const bundled = join('..', 'tools', 'ffmpeg', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  const file = join(mkdtempSync(join(tmpdir(), 'contentflow-')), 'clip-a.mp4')
  const inputs = ['-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4']
  execFileSync(existsSync(bundled) ? bundled : 'ffmpeg', ['-v', 'error', ...inputs, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file])
  return file
}

async function call<T>(request: APIRequestContext, method: string, path: string, data?: unknown): Promise<T> {
  const response = await request.fetch(`/api${path}`, { method, data: data as object })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

/** Product, tracking link and an approved post, as the user would prepare them. */
let content: { id: number; revision: number; video_id: number }

test('import a video and prepare an approved post', async ({ page, request }) => {
  await page.goto('/library')
  await page.getByRole('main').getByRole('button', { name: 'Nhập video' }).first().click()
  await page.locator('input[type=file]').first().setInputFiles(makeVideo())
  await page.getByRole('dialog').getByRole('button', { name: /^Nhập/ }).click()
  await expect.poll(async () => (await call<{ total: number }>(request, 'GET', '/videos')).total, { timeout: 20_000 }).toBe(1)

  const [account] = await call<{ id: number }[]>(request, 'POST', '/accounts/facebook/connect', { token: PAGE_TOKEN })
  const video = (await call<{ items: { id: number }[] }>(request, 'GET', '/videos')).items[0]
  const product = await call<{ id: number }>(request, 'POST', '/affiliate/products', { name: 'Bình giữ nhiệt', affiliate_url: 'https://s.shopee.vn/chung' })
  const draft = await call<{ id: number }>(request, 'POST', `/videos/${video.id}/content`)
  content = await call(request, 'PATCH', `/content/${draft.id}`, { title: 'Bài thử', caption: 'Nội dung thử', target_account_ids: [account.id], product_ids: [product.id], affiliate_placement: 'both' })
})

test('give the video its own tracking link in the Studio', async ({ page, request }) => {
  await page.goto(`/studio/${content.video_id}`)
  await page.getByRole('tab', { name: /Affiliate/ }).click()
  await page.getByRole('button', { name: 'Thêm link' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Affiliate Link').fill('https://s.shopee.vn/rieng-a')
  await dialog.getByLabel('Sub ID').fill('vid-a')
  await dialog.getByRole('button', { name: 'Lưu' }).click()
  await expect(page.getByText('Sub ID: vid-a')).toBeVisible()
  const current = await call<{ revision: number }>(request, 'GET', `/content/${content.id}`)
  await call(request, 'POST', `/content/${content.id}/approve`, { revision: current.revision })
})

test('schedule after the dry run, pause one post, resume it', async ({ page }) => {
  await page.goto(`/studio/${content.video_id}`)
  await page.getByRole('tab', { name: 'Xuất bản' }).click()
  await page.getByRole('button', { name: /Lên lịch/ }).last().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/đạt \d+ mục kiểm tra/)).toBeVisible()
  await expect(dialog.getByText('https://s.shopee.vn/rieng-a').first()).toBeVisible()
  await dialog.getByRole('button', { name: /Lên lịch cho 1 Page/ }).click()
  await expect(dialog).toBeHidden()

  await page.goto('/queue')
  const row = page.getByRole('listitem').filter({ hasText: 'Bài thử' })
  await row.getByRole('button', { name: /Thao tác/ }).click()
  await page.getByRole('menuitem', { name: 'Tạm dừng bài này' }).click()
  await expect(row.getByText('Tạm dừng bài này')).toBeVisible()
  await row.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(row.getByText('Đã lên lịch')).toBeVisible()
  await row.getByRole('button', { name: /Thao tác/ }).click()
  await page.getByRole('menuitem', { name: 'Hủy bài' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Hủy bài' }).click()
  await expect(row.getByText('Đã hủy')).toBeVisible()
})

test('publish to the fake Page exactly once', async ({ page, request }) => {
  await page.goto(`/studio/${content.video_id}`)
  await page.getByRole('tab', { name: 'Xuất bản' }).click()
  await page.getByRole('button', { name: /Đăng ngay/ }).last().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/đạt \d+ mục kiểm tra/)).toBeVisible()
  await dialog.getByRole('button', { name: /Đăng lên 1 Page/ }).click()
  await expect(dialog).toBeHidden()
  const posts = async () => (await call<{ total: number }>(request, 'GET', '/publishing/history')).total
  await expect.poll(posts, { timeout: 40_000, intervals: [1000] }).toBe(1)
  await page.goto('/history')
  await expect(page.getByText('Bài thử').first()).toBeVisible()
  expect(await posts()).toBe(1)
})

async function importReport(page: Page, name: string, text: string, prepare?: () => Promise<void>) {
  await page.getByRole('button', { name: 'Nhập báo cáo', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await page.locator('input[type=file][accept*=csv]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  await expect(dialog.getByText('Mỗi trạng thái nghĩa là gì?')).toBeVisible()
  await prepare?.()
  await dialog.getByRole('button', { name: /^Nhập \d+ dòng/ }).click()
  await dialog.getByRole('button', { name: 'Xong' }).click()
  await expect(dialog).toBeHidden()
}

test('import reports, credit the video, roll back', async ({ page }) => {
  await page.goto('/revenue')
  await importReport(page, 'thang-1.csv', FIRST)
  const pending = page.locator('div').filter({ has: page.locator('> .metric-label', { hasText: 'Chờ xác nhận' }) })
  await expect(pending).toContainText('10.000')
  await importReport(page, 'thang-1b.csv', SECOND, async () => {
    await page.getByLabel('Ý nghĩa của Duyệt đợt 2').selectOption('paid')
  })
  const table = page.getByRole('table').first()
  await expect(table.getByRole('row', { name: /clip-a/ })).toContainText('12.000')
  await expect(table.getByRole('row', { name: /clip-a/ })).toContainText('30.000')
  await page.getByRole('button', { name: 'D1' }).click()
  await expect(page.getByRole('dialog').getByText('Bản cũ')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/affiliate?tab=reports')
  await page.getByRole('listitem').filter({ hasText: 'thang-1b.csv' }).getByRole('button', { name: 'Hoàn tác' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'thang-1b.csv' }).getByRole('button', { name: 'Khôi phục' })).toBeVisible()
  await page.goto('/revenue')
  await expect(pending).toContainText('10.000')
  await page.goto('/affiliate?tab=reports')
  await page.getByRole('button', { name: 'Khôi phục' }).click()
  await expect(page.getByRole('button', { name: 'Khôi phục' })).toBeHidden()
})

test('full backup runs in the worker and can be checked', async ({ page }) => {
  await page.goto('/settings#backup')
  await page.getByRole('button', { name: 'Sao lưu đầy đủ' }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'contentflow-full-' })
  await expect(row).toBeVisible({ timeout: 20_000 })
  await row.getByRole('button', { name: 'Kiểm tra' }).click()
  await expect(page.getByText(/còn nguyên vẹn/)).toBeVisible({ timeout: 20_000 })
})
