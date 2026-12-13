export type RawBackupJobSettings = Record<string, unknown>

export function toNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined
}
