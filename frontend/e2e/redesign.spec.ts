/**
 * What the visual redesign could break without any other test noticing. Runs on its own empty or used data.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { expect, test, type Locator } from '@playwright/test'

/** WCAG contrast of an element's text against the nearest solid or gradient fill behind it. */
const contrast = (target: Locator) =>
  target.evaluate((element) => {
    const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number)
    const light = ([r, g, b]: number[]) => {
      const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * x + 0.7152 * y + 0.0722 * z
    }
    const style = getComputedStyle(element)
    const fills = style.backgroundImage.match(/rgba?\([^)]+\)/g) ?? [style.backgroundColor]
    const text = light(channels(style.color))
    return Math.min(...fills.map((fill) => light(channels(fill))).map((fill) => (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05)))
  })

for (const scheme of ['light', 'dark'] as const)
  test(`the current page is readable in the menu, ${scheme}`, async ({ page }) => {
    await page.addInitScript((theme) => localStorage.setItem('theme', theme), scheme)
    for (const [route, name] of [['/', 'Tổng quan'], ['/library', 'Thư viện video'], ['/youtube/seo', 'SEO và mô tả']]) {
      await page.goto(route)
      const link = page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name })
      await expect(link).toHaveAttribute('aria-current', 'page')
      expect(await contrast(link), `${name} in ${scheme}`).toBeGreaterThanOrEqual(4.5)
    }
  })

test('folded groups hide their links, and opening a page unfolds its group', async ({ page }) => {
  await page.goto('/library')
  const menu = page.getByRole('navigation', { name: 'Điều hướng chính' })
  const group = menu.getByRole('button', { name: 'Hệ thống' })
  await group.click()
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await expect(menu.getByRole('link', { name: 'Cài đặt' })).toBeHidden()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('Cài đặt')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/settings/)
  await expect(menu.getByRole('link', { name: 'Cài đặt' })).toBeVisible()
})

test('every counter on the dashboard opens its list, and nothing invents a number', async ({ page }) => {
  await page.goto('/')
  const main = page.getByRole('main')
  for (const [label, to] of [['Tổng video', '/library'], ['Chờ duyệt', '/library?status=awaiting_approval'], ['Đã lên lịch', '/queue?status=scheduled,remote_scheduled'], ['Thất bại', '/queue?status=failed']])
    await expect(main.getByRole('link', { name: new RegExp(`^${label}`) }).first()).toHaveAttribute('href', to)
  await main.getByRole('group', { name: 'Nền tảng' }).getByRole('button', { name: 'YouTube' }).click()
  await expect(main.getByText(/Chưa có số liệu từ YouTube|Video đăng gần đây/)).toBeVisible()
})

test('steps that wait for the user are marked, others are not', async ({ page }) => {
  await page.goto('/automation')
  const card = page.getByRole('article').filter({ hasText: 'Video dài thành nhiều clip' })
  await expect(card.getByRole('listitem').filter({ hasText: 'Bạn duyệt' })).toContainText('Chờ bạn')
  await expect(card.getByRole('listitem').filter({ hasText: 'Dựng clip' })).not.toContainText('Chờ bạn')
})

test('the week plan reports a failed request instead of loading for ever', async ({ page }) => {
  await page.route(/\/api\/jobs\?/, (route) => route.fulfill({ status: 500, json: { error: { code: 'internal', message: 'Máy chủ gặp lỗi.' } } }))
  await page.goto('/')
  const plan = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Bài đăng sắp tới' }) })
  await expect(plan.getByText('Máy chủ gặp lỗi.')).toBeVisible({ timeout: 15_000 })
  await expect(plan.getByRole('button', { name: 'Thử lại' })).toBeVisible()
})
