import { useXoaUpdateChannelLabels } from '@/modules/appliance/composables/use-xoa-update-channel-labels.composable.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoaUpdateChannelLabel() {
  const { t } = useI18n()

  const { channel } = useXoaUpdateChannel()

  const { getChannelLabel } = useXoaUpdateChannelLabels()

  const channelLabel = computed(() => {
    if (channel.value === undefined) {
      return t('unknown')
    }

    return getChannelLabel(channel.value)
  })

  return { channelLabel }
}
