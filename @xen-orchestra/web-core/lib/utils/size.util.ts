import { parse, raw, Scale, type Info } from 'human-format'

const scale = Scale.create(['', 'KiB', 'MiB', 'GiB', 'TiB'], 1024)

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

export const SIZE_UNITS: SizeUnit[] = ['MiB', 'GiB', 'TiB']

export function sizeToBytes(value: number, unit: SizeUnit): number {
  return Math.round(parse(`${value} ${unit}`, { scale }))
}

// Picks the largest unit giving a number of at least 1, so 1.5 GiB never shows as 1536 MiB
export function bytesToSize(bytes: number, units: SizeUnit[]): { value: number; unit: SizeUnit } {
  const unitsByFactor = [...units].sort((unitA, unitB) => sizeToBytes(1, unitA) - sizeToBytes(1, unitB))
  const unit = unitsByFactor.reduce(
    (bestUnit, candidateUnit) => (bytes >= sizeToBytes(1, candidateUnit) ? candidateUnit : bestUnit),
    unitsByFactor[0]
  )

  return { value: Math.round((bytes / sizeToBytes(1, unit)) * 100) / 100, unit }
}
