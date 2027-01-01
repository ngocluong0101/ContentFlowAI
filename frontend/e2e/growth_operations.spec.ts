/**
 * Automation runs with their decisions, the daily workbench, reports, experiments and the system page.
 * Runs alone or after the other flows. There is no Ollama here, so answers are pasted like from any other AI.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { call, importVideo, makeVideo } from './helpers'

const shot = async (page: Page, name: string) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: join(process.env.E2E_SHOTS, `${name}.png`), fullPage: true }) }
const errors: string[] = []
test.describe.configure({ mode: 'serial' })
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
})
test.afterEach(() => expect(errors.splice(0)).toEqual([]))

test('turn a video into a clip, deciding at each gate', async ({ page, request }) => {
  const videoId = await importVideo(page, request, makeVideo('nguon-quy-trinh', 1210, 12, 5.5))
  await page.goto('/automation')
  await page.getByRole('button', { name: 'Bắt đầu: Video dài thành nhiều clip' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Bắt đầu' })).toBeDisabled()
  await dialog.getByLabel('Video nguồn').selectOption(String(videoId))
  await dialog.getByLabel('Độ dài mỗi clip').fill('5')
  await shot(page, 'automation-start')
  await dialog.getByRole('button', { name: 'Bắt đầu' }).click()

  const step = page.locator('[aria-current=step]')
  await expect(step).toContainText('Lấy lời thoại')
  await step.getByRole('button', { name: 'Bỏ qua bước này' }).click()
  await expect(step).toContainText('Bạn chọn clip', { timeout: 20_000 })
  await expect(step.getByRole('button', { name: 'Bỏ qua bước này' })).toHaveCount(0)
  await step.getByRole('checkbox').first().click()
  await shot(page, 'automation-choose')
  await step.getByRole('button', { name: 'Dùng 1 mục đã chọn' }).click()

  await expect(step).toContainText('Viết nội dung', { timeout: 25_000 })
  await step.getByRole('button', { name: 'Dán câu trả lời' }).click()
  await expect(dialog.getByLabel('Prompt')).toHaveValue(/\S/)
  await dialog.getByLabel('Câu trả lời của AI').fill('xin chào')
  await dialog.getByRole('button', { name: 'Dùng câu trả lời' }).click()
  await expect(page.getByText('Chưa dùng được câu trả lời này.').first()).toBeVisible()
  await dialog.getByLabel('Câu trả lời của AI').fill(JSON.stringify({ title: 'Mẹo bếp', caption: 'Thử ngay hôm nay', hashtags: ['#bep'] }))
  await dialog.getByRole('button', { name: 'Dùng câu trả lời' }).click()
  await expect(dialog).toBeHidden()
  await expect(step).toContainText('Bạn duyệt')
})

test('approve the clip after reading the warnings, then finish the run', async ({ page }) => {
  await page.goto('/automation')
  await page.getByRole('link', { name: /Video dài thành nhiều clip/ }).first().click()
  const step = page.locator('[aria-current=step]')
  await expect(step).toContainText('Bạn duyệt')
  await shot(page, 'automation-review')
  await step.getByRole('link', { name: 'Mở video để duyệt' }).click()
  const panel = page.getByRole('region', { name: 'Bảng thuộc tính' })
  await expect(panel.getByText('Chưa ghi nguồn và quyền sử dụng video.')).toBeVisible()
  await shot(page, 'quality')
  // Going back from the warnings approves nothing.
  await panel.getByRole('button', { name: 'Duyệt nội dung' }).click()
  await page.getByRole('button', { name: 'Quay lại' }).click()
  await expect(panel.getByRole('button', { name: 'Duyệt nội dung' })).toBeVisible()
  await panel.getByRole('button', { name: 'Duyệt nội dung' }).click()
  await page.getByRole('button', { name: 'Đã xem, duyệt nội dung' }).click()
  await expect(panel.getByRole('button', { name: 'Rút duyệt' })).toBeVisible()

  await page.goto('/automation')
  await page.getByRole('link', { name: /Video dài thành nhiều clip/ }).first().click()
  await expect(step).toContainText('Bạn lên lịch', { timeout: 15_000 })
  await step.getByRole('button', { name: 'Bỏ qua bước này' }).click()
  await expect(page.getByText('Hoàn tất').first()).toBeVisible()
  await shot(page, 'automation-done')
})

test('close the week and stop a run', async ({ page }) => {
  await page.goto('/automation')
  await page.getByRole('button', { name: 'Bắt đầu: Tổng kết tuần' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu' }).click()
  const step = page.locator('[aria-current=step]')
  await expect(step).toContainText('Bạn nhập báo cáo Affiliate', { timeout: 20_000 })
  await step.getByRole('button', { name: 'Bỏ qua bước này' }).click()
  await expect(page.getByRole('heading', { name: 'Xử lý video' })).toBeVisible()
  await shot(page, 'automation-weekly')

  await page.goto('/automation')
  await page.getByRole('button', { name: 'Bắt đầu: Tổng kết tuần' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Bắt đầu' }).click()
  await expect(step).toContainText('Bạn nhập báo cáo Affiliate', { timeout: 20_000 })
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Quy trình đang chờ bạn/ })).toBeVisible()
  await shot(page, 'workbench')
  await page.getByRole('link', { name: /Quy trình đang chờ bạn/ }).click()
  await page.getByRole('link', { name: /Tổng kết tuần.*Chờ bạn/ }).first().click()
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  await page.getByRole('button', { name: 'Dừng quy trình' }).click()
  await expect(page.getByText('Đã hủy').first()).toBeVisible()
  await page.getByRole('button', { name: 'Xóa', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Xóa' }).click()
  await expect(page).toHaveURL(/\/automation$/)
})

test('read and export the report, then record an experiment', async ({ page }) => {
  await page.goto('/growth')
  await expect(page.getByRole('heading', { name: /Đã đăng \d+ bài/ })).toBeVisible()
  await page.getByLabel('Khoảng thời gian').selectOption('30')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất CSV' }).click()
  expect((await download).suggestedFilename()).toMatch(/^bao-cao-.*\.csv$/)
  await shot(page, 'report')

  await page.getByRole('tab', { name: 'Thử nghiệm nội dung' }).click()
  await page.getByRole('button', { name: 'Thêm thử nghiệm' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên thử nghiệm').fill('Mở đầu bằng câu hỏi')
  await dialog.getByLabel('Trạng thái').selectOption('done')
  await shot(page, 'experiment-form')
  await dialog.getByRole('button', { name: 'Lưu thử nghiệm' }).click()
  await expect(page.getByText('Hãy ghi kết luận trước khi kết thúc thử nghiệm.')).toBeVisible()
  await dialog.getByLabel('Trạng thái').selectOption('running')
  await dialog.getByRole('button', { name: 'Lưu thử nghiệm' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Mở đầu bằng câu hỏi' })).toBeVisible()
  await expect(page.getByText(/Kết quả không chứng minh nguyên nhân/)).toBeVisible()
  await shot(page, 'experiments')
})

test('check this computer, and only stop the app after confirming', async ({ page, request }) => {
  await page.goto('/system')
  await expect(page.getByText('Kho token')).toBeVisible()
  await page.getByRole('button', { name: 'Thử kết nối' }).click()
  await expect(page.getByText('YouTube: không kết nối được')).toBeVisible()
  const start = page.getByRole('switch', { name: /Tự chạy khi đăng nhập/ })
  await expect(start).not.toBeChecked()
  await start.click()
  await page.getByRole('button', { name: 'Bật tự chạy' }).click()
  await expect(start).toBeChecked()
  await shot(page, 'system')
  await start.click()
  await expect(start).not.toBeChecked()
  await page.getByRole('button', { name: 'Tắt ứng dụng' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Quay lại' }).click()
  await call(request, 'GET', '/health')
})
