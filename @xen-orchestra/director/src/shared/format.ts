import { NOW } from '@/stores/fixtures.ts'

export function formatMoney(value: number, currency: string, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits }).format(value)
}

export function formatRate(value: number, currency: string): string {
  return `${formatMoney(value, currency, 4)}/h`
}

export function formatGiB(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(2)} GiB`
}

const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 24 * MS_PER_HOUR

export function hoursBetween(from: Date, to: Date): number {
  return Math.max(0, (to.getTime() - from.getTime()) / MS_PER_HOUR)
}

export function daysUntil(date: string, now: Date = NOW): number {
  return Math.ceil((new Date(date).getTime() - now.getTime()) / MS_PER_DAY)
}

/** "9 hours ago", "yesterday", "2 days ago" */
export function formatRelative(date: string, now: Date = NOW): string {
  const hours = hoursBetween(new Date(date), now)
  if (hours < 1) {
    return 'just now'
  }
  if (hours < 24) {
    const h = Math.round(hours)
    return `${h} hour${h > 1 ? 's' : ''} ago`
  }
  const days = Math.floor(hours / 24)
  if (days === 1) {
    return 'yesterday'
  }
  return `${days} days ago`
}

export function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(date))
}

export function startOfMonth(now: Date = NOW): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

export function endOfMonth(now: Date = NOW): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
}

export function monthLabel(now: Date = NOW): string {
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(now)
}
