import { V2V_PLATFORM } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// The name of each platform a source can be on, as the source step offers and tags them
export function useV2vPlatformLabels() {
  const { t } = useI18n()

  const platformLabels = computed<Record<V2V_PLATFORM, string>>(() => ({
    [V2V_PLATFORM.VMWARE]: t('vmware'),
    [V2V_PLATFORM.HYPERV]: t('hyperv'),
  }))

  return { platformLabels }
}
