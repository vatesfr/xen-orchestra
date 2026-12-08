import { useXoaUpdateChannelLabel } from '@/modules/appliance/composables/use-xoa-update-channel-label.composable.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const channelResource = mockedExport(useXoaUpdateChannel)

const channel = ref<string | undefined>()

beforeEach(() => {
  channel.value = 'stable'
  channelResource.mockReturnValue({ channel })
})

function mountChannelLabel() {
  return mountComposable(() => useXoaUpdateChannelLabel()).wrapper.vm
}

describe('channelLabel', () => {
  it('is the channel of the updates', () => {
    expect(mountChannelLabel().channelLabel).toBe('stable')
  })

  it('is unknown while the channel is not known', () => {
    channel.value = undefined

    expect(mountChannelLabel().channelLabel).toBe(t('unknown'))
  })

  it('follows the channel', () => {
    const composable = mountChannelLabel()

    channel.value = 'latest'

    expect(composable.channelLabel).toBe('latest')
  })
})
