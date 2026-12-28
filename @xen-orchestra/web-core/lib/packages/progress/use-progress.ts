import { toComputed } from '@core/utils/to-computed.util.ts'
import { getUsageRatio } from '@core/utils/usage-ratio.util.ts'
import type { Progress } from './types.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useProgress(
  rawCurrent: MaybeRefOrGetter<number>,
  rawTotal: MaybeRefOrGetter<number>,
  rawNoRuler: MaybeRefOrGetter<boolean> = false
): Progress {
  const current = toComputed(rawCurrent)

  const total = toComputed(rawTotal)

  const noRuler = toComputed(rawNoRuler)

  const percentage = computed(() => getUsageRatio(current.value, total.value) * 100)

  const percentageCap = computed(() => Math.max(100, Math.ceil(percentage.value / 100) * 100))

  const fillWidth = computed(() => {
    const max = noRuler.value ? 100 : percentageCap.value

    return `${(Math.min(percentage.value, max) / max) * 100}%`
  })

  return {
    current,
    total,
    percentage,
    fillWidth,
    percentageCap,
  }
}
