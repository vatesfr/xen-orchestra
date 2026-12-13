import { useXoaChangelogUrl } from '@/modules/appliance/composables/use-xoa-changelog-url.composable.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const channelResource = mockedExport(useXoaUpdateChannel)

const channel = ref<string | undefined>()

beforeEach(() => {
  channel.value = 'stable'
  channelResource.mockReturnValue({ channel })
})

function mountChangelogUrl() {
  return mountComposable(() => useXoaChangelogUrl()).wrapper.vm
}

describe('changelogUrl', () => {
  it('points to the release of the channel in the changelog', () => {
    expect(mountChangelogUrl().changelogUrl).toBe(`${XO_LINKS.CHANGELOG}#stable`)
  })

  it('follows the channel', () => {
    const composable = mountChangelogUrl()

    channel.value = 'latest'

    expect(composable.changelogUrl).toBe(`${XO_LINKS.CHANGELOG}#latest`)
  })

  it('encodes a custom channel', () => {
    channel.value = 'fix 1234'

    expect(mountChangelogUrl().changelogUrl).toBe(`${XO_LINKS.CHANGELOG}#fix%201234`)
  })

  it('is the whole changelog while the channel is not known', () => {
    channel.value = undefined

    expect(mountChangelogUrl().changelogUrl).toBe(XO_LINKS.CHANGELOG)
  })
})
