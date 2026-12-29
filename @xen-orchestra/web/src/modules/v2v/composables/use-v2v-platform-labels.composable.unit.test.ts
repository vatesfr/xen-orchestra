import { useV2vPlatformLabels } from '@/modules/v2v/composables/use-v2v-platform-labels.composable.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { V2V_PLATFORM } from '@vates/types'

describe('platformLabels', () => {
  it('names each platform', () => {
    const labels = mountComposableWithI18n(() => useV2vPlatformLabels())

    expect(labels.platformLabels).toEqual({
      [V2V_PLATFORM.VMWARE]: labels.t('vmware'),
      [V2V_PLATFORM.HYPERV]: labels.t('hyperv'),
    })
  })
})
