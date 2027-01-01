/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

export function formatDuration(seconds: number): string {
  const total = Math.floor(seconds)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`
}

/** Editable clock with hundredths: 1:02.50 */
export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${(seconds - minutes * 60).toFixed(2).padStart(5, '0')}`
}

/** "90", "1:30" or "1:02:03.5" to seconds. */
export function parseClock(text: string): number | null {
  const pieces = text.trim().replace(',', '.').split(':')
  if (!pieces.length || pieces.length > 3 || pieces.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null
  return pieces.reduce((total, piece) => total * 60 + Number(piece), 0)
}

const number = new Intl.NumberFormat('vi-VN')
export const formatNumber = (value: number | null | undefined) => (value == null ? '—' : number.format(value))
export const formatVnd = (value: number | null | undefined) => (value == null ? '—' : `${number.format(value)} ₫`)
/** Amounts arrive in the currency's smallest unit. */
export function formatMoney(value: number | null | undefined, currency: string, decimals: number): string {
  if (value == null) return '—'
  return currency === 'VND' ? formatVnd(value) : `${(value / 10 ** decimals).toLocaleString('vi-VN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} ${currency}`
}
export const CURRENCY_DECIMALS: Record<string, number> = { VND: 0, USD: 2, EUR: 2, GBP: 2, SGD: 2, MYR: 2, THB: 2, PHP: 2, IDR: 0, JPY: 0 }
export const formatPercent = (value: number | null | undefined) =>
  value == null ? '—' : `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`
