import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoaUpdateChannelLabel() {
  const { t } = useI18n()

  const { channel } = useXoaUpdateChannel()

  const channelLabel = computed(() => {
    if (channel.value === undefined) {
      return t('unknown')
    }

    return channel.value
  })

  return { channelLabel }
}
