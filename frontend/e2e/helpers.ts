/** Shared by the browser tests. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type APIRequestContext, type Page } from '@playwright/test'

/** A few seconds of test pattern. The tone makes each file different, so none counts as a duplicate. */
export function makeVideo(name = 'clip-a', tone = 440, seconds = 4): string {
  const bundled = join('..', 'tools', 'ffmpeg', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  const file = join(mkdtempSync(join(tmpdir(), 'contentflow-')), `${name}.mp4`)
  const inputs = ['-f', 'lavfi', '-i', `testsrc2=size=540x960:rate=30:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=${tone}:duration=${seconds}`]
  execFileSync(existsSync(bundled) ? bundled : 'ffmpeg', ['-v', 'error', ...inputs, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file])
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
