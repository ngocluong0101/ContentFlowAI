/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { toast } from 'sonner'
import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Without this, custom sizes such as text-title would be mistaken for colours and dropped.
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['micro', 'support', 'section', 'title', 'metric'] }], shadow: [{ shadow: ['card', 'pop'] }] } },
})
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

/** Copies and says so. Browsers may refuse, and silence would leave the old clipboard to be pasted. */
export async function copyText(text: string, done: string, description?: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(done, { description })
    return true
  } catch {
    toast.error('Trình duyệt không cho sao chép.', { description: 'Bấm vào trang rồi thử lại, hoặc chọn văn bản và nhấn Ctrl + C.' })
    return false
  }
}

export function downloadUrl(url: string): void {
  const link = document.createElement('a')
  link.href = url
  link.download = ''
  link.click()
}

export function downloadJson(name: string, data: unknown): void {
  save(name, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
}

export const downloadText = (name: string, text: string) => save(name, new Blob([text], { type: 'text/plain;charset=utf-8' }))

function save(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

const cell = (value: unknown) => {
  const text = String(value ?? '')
  // A leading =, +, - or @ would run as a formula when the file is opened in Excel.
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
export const toCsv = (rows: unknown[][]) => `\ufeff${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`

export function downloadCsv(name: string, rows: unknown[][]): void {
  save(name, new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }))
}

/** "a, b" or "#a #b" to a clean list. */
export const splitList = (text: string, separator: RegExp = /[,\n]+/) =>
  text
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean)

/** Lower case without Vietnamese marks, so "lich dang" finds "Lịch đăng". */
export const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
