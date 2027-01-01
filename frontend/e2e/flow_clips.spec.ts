/**
 * Several clips out of one video, each with its own content. Real FFmpeg, fake platforms.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { call, importVideo, makeVideo } from './helpers'

interface Clip { id: number; name: string; status: string; output_video_id: number | null; ranges: { start: number; end: number }[]; recipe: { speed: number } }
const errors: string[] = []
let source = 0
test.describe.configure({ mode: 'serial' })
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
})
test.afterEach(() => expect(errors.splice(0)).toEqual([]))

const shot = (page: Page, name: string) => (process.env.E2E_SHOTS ? page.screenshot({ path: join(process.env.E2E_SHOTS, `${name}.png`) }) : undefined)
const panel = (page: Page) => page.getByRole('region', { name: 'Bảng thuộc tính' })
const openClips = async (page: Page) => {
  await page.goto(`/studio/${source}`)
  await page.getByRole('tab', { name: 'Clip' }).click()
}

test('save a brand kit in settings', async ({ page, request }) => {
  await page.goto('/settings#brand')
  await page.getByRole('button', { name: 'Thêm Brand Kit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên Brand Kit').fill('Kênh gia dụng')
  await dialog.getByLabel('Kêu gọi hành động').fill('Theo dõi để xem thêm')
  await dialog.getByLabel('Hộp nền sau chữ').click()
  await shot(page, 'clips-brand')
  await dialog.getByRole('button', { name: 'Lưu Brand Kit' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Kênh gia dụng')).toBeVisible()
  const [kit] = await call<{ cta: string; subtitle_style: { background: boolean } }[]>(request, 'GET', '/brand-kits')
  expect([kit.cta, kit.subtitle_style.background]).toEqual(['Theo dõi để xem thêm', true])
})

test('suggestions come from the saved subtitles', async ({ page, request }) => {
  source = await importVideo(page, request, makeVideo('nguon-clip', 660, 24))
  await call(request, 'PUT', `/videos/${source}/subtitles`, { segments: [{ start: 0.2, end: 1.6, text: 'Bình này có giữ nóng không?' }, { start: 2, end: 3.6, text: 'Nắp đậy rất kín.' }, { start: 4, end: 15, text: 'Mình rót nước sôi vào rồi chờ.' }, { start: 15.5, end: 23, text: 'Vẫn còn nóng.' }] })
  await openClips(page)
  await page.getByRole('button', { name: 'Gợi ý đoạn' }).click()
  await page.getByLabel('Độ dài mong muốn').selectOption('15')
  await page.getByRole('button', { name: 'Phân tích video' }).click()
  await expect(page.getByRole('button', { name: 'Phân tích lại' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Đây không phải dự đoán lượt xem')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Đoạn được đề xuất' }).getByText(/Lý do/).first()).toBeVisible()
})

test('read an AI answer, drop the invented line, add the rest', async ({ page, request }) => {
  const { prompt } = await call<{ prompt: string }>(request, 'GET', `/videos/${source}/clip-prompt`)
  const ref = /"ref": "(\w+)"/.exec(prompt)![1]
  await openClips(page)
  await page.getByRole('button', { name: 'Hỏi AI' }).click()
  const clips = [{ from_line: 1, to_line: 1, name: 'Câu hỏi', title: 'Có giữ nóng không', kind: 'review' }, { from_line: 2, to_line: 2, name: 'Nắp đậy' }, { from_line: 9, to_line: 12 }]
  await page.getByLabel('Câu trả lời của AI').fill(JSON.stringify({ ref, clips }))
  await page.getByRole('button', { name: 'Đọc câu trả lời' }).click()
  await expect(page.getByText(/Mục 3: dòng 9–12 không có trong lời thoại/)).toBeVisible()
  await shot(page, 'clips-ai')
  await page.getByRole('button', { name: 'Thêm 2 clip' }).click()
  await expect(page.getByRole('list', { name: 'Danh sách clip' }).getByRole('listitem')).toHaveCount(2)
})

test('edit one clip, undo a change, save', async ({ page, request }) => {
  await openClips(page)
  await page.getByRole('list', { name: 'Danh sách clip' }).getByRole('button', { name: /^Câu hỏi/ }).click()
  const inspector = panel(page)
  await inspector.getByLabel('Kết thúc đoạn 1').fill('0:99.00')
  await expect(inspector.getByText(/nằm trong video/)).toBeVisible()
  await expect(inspector.getByRole('button', { name: 'Lưu', exact: true })).toBeDisabled()
  await inspector.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(inspector.getByLabel('Kết thúc đoạn 1')).toHaveValue('0:01.60')
  await inspector.getByLabel('Brand Kit').selectOption({ label: 'Kênh gia dụng' })
  await inspector.getByRole('checkbox', { name: /^Gắn cứng phụ đề/ }).click()
  await inspector.getByRole('button', { name: 'Thêm chữ' }).click()
  await inspector.getByRole('textbox', { name: 'Chữ 1' }).fill('Thử thật')
  await shot(page, 'clips-edit')
  // The timeline edits the same clip.
  await page.getByRole('button', { name: /^Cuối đoạn 1/ }).press('ArrowRight')
  await expect(inspector.getByLabel('Kết thúc đoạn 1')).toHaveValue('0:01.70')
  await inspector.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByText('Đã lưu clip.')).toBeVisible()
  const [clip] = await call<Clip[]>(request, 'GET', `/videos/${source}/clips`)
  expect(clip.ranges).toEqual([{ start: 0.2, end: 1.7 }])
  await inspector.getByRole('button', { name: 'Danh sách clip' }).click()
})

test('render both into videos with their own content', async ({ page, request }) => {
  await openClips(page)
  await page.getByLabel('Chọn tất cả').click()
  await page.getByRole('button', { name: 'Dựng 2 clip' }).click()
  const list = page.getByRole('list', { name: 'Danh sách clip' })
  await expect(list.getByText('Hoàn tất')).toHaveCount(2, { timeout: 40_000 })
  await shot(page, 'clips-list')
  const clips = await call<Clip[]>(request, 'GET', `/videos/${source}/clips`)
  expect(new Set(clips.map((c) => c.output_video_id)).size).toBe(2)
  await list.getByRole('link', { name: 'Mở video đã dựng' }).first().click()
  await expect(page).toHaveURL(new RegExp(`/studio/${clips[0].output_video_id}$`))
  await page.getByRole('tab', { name: 'Nội dung' }).click()
  await expect(panel(page).getByRole('textbox', { name: 'Tiêu đề' })).toHaveValue('Có giữ nóng không')
  await expect(panel(page).getByRole('textbox', { name: 'Kêu gọi hành động' })).toHaveValue('Theo dõi để xem thêm')
})

test('leaving with an unsaved clip asks first', async ({ page }) => {
  await openClips(page)
  await page.getByRole('list', { name: 'Danh sách clip' }).getByRole('button', { name: /^Nắp đậy/ }).click()
  await panel(page).getByLabel('Tên clip').fill('Tên khác')
  await page.getByRole('link', { name: 'Hàng đợi' }).first().click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Quay lại' }).click()
  await expect(panel(page).getByLabel('Tên clip')).toHaveValue('Tên khác')
})

test('the clip editor fits narrow windows', async ({ page }) => {
  await page.goto('/')
  for (const [width, scheme] of [[390, 'dark'], [1280, 'light'], [1440, 'dark']] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate((theme) => localStorage.setItem('theme', theme), scheme)
    await openClips(page)
    await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^(?!.*dark)/)
    await page.getByRole('list', { name: 'Danh sách clip' }).getByRole('button', { name: /^Câu hỏi/ }).click()
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(extra).toBeLessThanOrEqual(0)
    const inside = await panel(page).getByRole('tabpanel', { name: 'Clip' }).evaluate((e) => e.scrollWidth - e.clientWidth)
    expect(inside, `clip editor at ${width}px`).toBeLessThanOrEqual(0)
    await panel(page).getByText('Nhịp và âm thanh').scrollIntoViewIfNeeded()
    await shot(page, `clips-form-${width}`)
  }
})
