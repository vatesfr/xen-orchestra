const LOCALE = 'fr-FR'

export function formatMoney(value: number, currency: string, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency, maximumFractionDigits }).format(value)
}

export function formatNumber(value: number, maximumFractionDigits = 1): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits }).format(value)
}

export function formatGiB(bytes: number): string {
  return `${formatNumber(bytes / 1024 ** 3)} Gio`
}

export function formatDate(value: string | number): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long' }).format(new Date(value))
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`)
  )
}

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7)
}

/** Linear projection of a month-to-date amount to the end of the month */
export function projectMonth(total: number, month: string, now = new Date()): number {
  const start = new Date(`${month}-01T00:00:00Z`)
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1)
  const elapsed = Math.min(now.getTime(), end.getTime()) - start.getTime()
  return elapsed <= 0 ? 0 : (total * (end.getTime() - start.getTime())) / elapsed
}

export const STATE_LABEL: Record<string, string> = {
  Running: 'En marche',
  Halted: 'Arrêtée',
  Paused: 'En pause',
  Suspended: 'Suspendue',
}

/** Memory allocated to a VM: the configured maximum, not the guest's current memory (0 while booting) */
export function allocatedMemory(vm: { memory: { size: number; dynamic?: [number, number] } }): number {
  return vm.memory.dynamic?.[1] ?? vm.memory.size
}
