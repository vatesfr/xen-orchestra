import { ONE_GB, useGbSizeValues } from '@core/utils/query-builder/use-gb-size-values.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { describe, expect, it } from 'vitest'

function getGbSizeValues(sizes: number[]) {
  return mountComposable(() => ({ values: useGbSizeValues(sizes) })).wrapper.vm.values
}

describe('useGbSizeValues', () => {
  it('labels each size in GB, keyed by its value in bytes', () => {
    expect(getGbSizeValues([1, 4])).toEqual({
      [ONE_GB]: t('n-gb', { n: 1 }),
      [4 * ONE_GB]: t('n-gb', { n: 4 }),
    })
  })
})
