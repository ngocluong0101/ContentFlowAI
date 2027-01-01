/**
 * Every route at common widths, in both colour schemes, with whatever data the flow tests left behind.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

const ROUTES = ['/', '/library', '/studio', '/assistant', '/prompts', '/affiliate', '/affiliate?tab=links', '/revenue', '/research', '/research?tab=references', '/ideas', '/facebook/page', '/facebook/posts', '/facebook/comments', '/facebook/insights', '/youtube/channel', '/youtube/posts', '/youtube/seo', '/youtube/thumbnail', '/youtube/playlists', '/youtube/captions', '/youtube/comments', '/youtube/analytics', '/calendar', '/queue', '/accounts', '/history', '/analytics', '/automation', '/growth', '/growth?tab=experiments', '/system', '/logs', '/settings']
for (const [width, scheme] of [[1440, 'light'], [1280, 'dark'], [768, 'light'], [390, 'dark']] as const)
  test(`no page overflows at ${width}px, ${scheme}`, async ({ browser, baseURL }) => {
    // About thirty pages in one test.
    test.setTimeout(150_000)
    const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, colorScheme: scheme })
    await context.addInitScript((theme) => localStorage.setItem('theme', theme), scheme)
    const page = await context.newPage()
    for (const route of ROUTES) {
      await page.goto(route)
      await expect(page.getByRole('main')).toBeVisible()
      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => undefined)
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(extra, `${route} is wider than the window`).toBeLessThanOrEqual(0)
      if (process.env.E2E_SHOTS) await page.screenshot({ path: join(process.env.E2E_SHOTS, `${width}${route.replace(/\W+/g, '-')}.png`), fullPage: true })
    }
    await context.close()
  })
