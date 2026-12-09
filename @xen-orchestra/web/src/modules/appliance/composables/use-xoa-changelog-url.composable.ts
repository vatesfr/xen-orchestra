import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import { computed } from 'vue'

export function useXoaChangelogUrl() {
  const { channel } = useXoaUpdateChannel()

  const changelogUrl = computed(() => {
    if (channel.value === undefined) {
      return XO_LINKS.CHANGELOG
    }

    return `${XO_LINKS.CHANGELOG}#${encodeURIComponent(channel.value)}`
  })

  return { changelogUrl }
}
