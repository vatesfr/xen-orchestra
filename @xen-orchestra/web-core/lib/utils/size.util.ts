import { parse, raw, Scale, type Info } from 'human-format'

// The empty unit is human-format's plain byte count, shown as `B` by `formatSizeRaw`
const SIZE_UNIT_BYTES = { '': 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 }

const scale = new Scale(SIZE_UNIT_BYTES)

export type SizeInfo = Info<Scale<'B' | 'KiB' | 'MiB' | 'GiB' | 'TiB'>>

export function formatSizeRaw(bytes: number, decimals: number): SizeInfo
export function formatSizeRaw(bytes: undefined, decimals: number): undefined
export function formatSizeRaw(bytes: number | undefined, decimals: number): SizeInfo | undefined
export function formatSizeRaw(bytes: number | undefined, decimals: number): SizeInfo | undefined {
  if (bytes === undefined) {
    return undefined
  }

  const result = raw(bytes, { maxDecimals: decimals, scale })

  return { ...result, prefix: result.prefix === '' ? 'B' : result.prefix }
}

export const formatSizeParse = (size: number | undefined, unit?: string) => {
  if (size === undefined) {
    return undefined
  }

  let value = String(size)
  if (unit !== undefined) {
    value += ` ${unit}`
  }

  const result = parse(value, { scale })
  if (isNaN(result)) {
    console.error(`[formatSizeParse]: got ${result}, expected a number`)
    return undefined
  }

  return result
}

export function formatSize(bytes: number, decimals: number): string {
  const { value, prefix } = formatSizeRaw(bytes, decimals)

  return `${value} ${prefix}`
}

export type SizeUnit = 'MiB' | 'GiB' | 'TiB'

export type SizeUnits = [SizeUnit, ...SizeUnit[]]

export const SIZE_UNITS: SizeUnits = ['MiB', 'GiB', 'TiB']

export function sizeToBytes(value: number, unit: SizeUnit): number {
  return Math.round(value * SIZE_UNIT_BYTES[unit])
}

// Picks the largest unit giving a number of at least 1, so 1.5 GiB never shows as 1536 MiB
export function bytesToSize(bytes: number, units: SizeUnit[]): { value: number; unit: SizeUnit } {
  const unitScale = new Scale(
    Object.fromEntries(units.map(unit => [unit, SIZE_UNIT_BYTES[unit]])) as Record<SizeUnit, number>
  )
  const { value, prefix } = raw(bytes, { scale: unitScale, maxDecimals: 2 })

  // `raw` gives an empty unit for zero, which its types omit
  return { value, unit: prefix || unitScale.findPrefix(bytes).prefix }
}
