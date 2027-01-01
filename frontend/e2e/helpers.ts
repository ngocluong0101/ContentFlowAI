/** Shared by the browser tests. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type APIRequestContext, type Page } from '@playwright/test'

/** A few seconds of test pattern, silent for a second after `pause`. The tone makes each file different, so none counts as a duplicate. */
export function makeVideo(name = 'clip-a', tone = 440, seconds = 4, pause = 0): string {
  const bundled = join('..', 'tools', 'ffmpeg', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  const file = join(mkdtempSync(join(tmpdir(), 'contentflow-')), `${name}.mp4`)
  const inputs = ['-f', 'lavfi', '-i', `testsrc2=size=540x960:rate=30:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=${tone}:duration=${seconds}`]
  execFileSync(existsSync(bundled) ? bundled : 'ffmpeg', ['-v', 'error', ...inputs, ...(pause ? ['-af', `volume=0:enable='between(t,${pause},${pause + 1})'`] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file])
  return file
}

export async function call<T>(request: APIRequestContext, method: string, path: string, data?: unknown): Promise<T> {
  const response = await request.fetch(`/api${path}`, { method, data: data as object })
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

export async function importVideo(page: Page, request: APIRequestContext, file: string): Promise<number> {
  const before = (await call<{ total: number }>(request, 'GET', '/videos')).total
  await page.goto('/library')
  await page.getByRole('main').getByRole('button', { name: 'Nhập video' }).first().click()
  await page.locator('input[type=file]').first().setInputFiles(file)
  await page.getByRole('dialog').getByRole('button', { name: /^Nhập/ }).click()
  await expect.poll(async () => (await call<{ total: number }>(request, 'GET', '/videos')).total, { timeout: 20_000 }).toBe(before + 1)
  const { items } = await call<{ items: { id: number }[] }>(request, 'GET', '/videos')
  return Math.max(...items.map((v) => v.id))
}

const CLIENT = JSON.stringify({ installed: { client_id: '123-abc.apps.googleusercontent.com', client_secret: 'GOCSPX-testsecret0123' } })

/** Goes through the whole connect dialog. Google's consent page is answered here, so nothing leaves the machine. */
export async function connectYouTube(page: Page, extras: string[] = []): Promise<void> {
  await page.context().route('https://accounts.google.com/**', (route) => {
    const sent = new URL(route.request().url()).searchParams
    const back = `${sent.get('redirect_uri')}/?state=${sent.get('state')}&code=4/testcode`
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` })
  })
  await page.goto('/accounts?connect=youtube')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Hoặc dán nội dung tệp').fill(CLIENT)
  await dialog.getByRole('button', { name: 'Lưu và tiếp tục' }).click()
  for (const name of ['Quản lý lịch và playlist', ...extras]) await dialog.getByRole('checkbox', { name }).click()
  await dialog.getByRole('button', { name: 'Mở trang cấp quyền của Google' }).click()
  await expect(dialog.getByText('@kenhthu')).toBeVisible()
  await dialog.getByRole('button', { name: 'Đúng kênh này' }).click()
  await expect(dialog).toBeHidden()
}
