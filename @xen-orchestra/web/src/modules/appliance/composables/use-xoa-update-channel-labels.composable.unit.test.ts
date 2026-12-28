import { useXoaUpdateChannelLabels } from '@/modules/appliance/composables/use-xoa-update-channel-labels.composable.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountChannelLabels() {
  return mountComposable(() => useXoaUpdateChannelLabels()).wrapper.vm
}

describe('getChannelLabel', () => {
  it('translates the latest channel', () => {
    expect(mountChannelLabels().getChannelLabel('latest')).toBe(t('appliance:channel-latest'))
  })

  it('translates the stable channel', () => {
    expect(mountChannelLabels().getChannelLabel('stable')).toBe(t('appliance:channel-stable'))
  })

  it('is the channel name for a custom channel', () => {
    expect(mountChannelLabels().getChannelLabel('fix-1234')).toBe('fix-1234')
  })
})

describe('getChannelDescription', () => {
  it('describes the latest channel', () => {
    expect(mountChannelLabels().getChannelDescription('latest')).toBe(t('appliance:channel-latest-description'))
  })

  it('describes the stable channel', () => {
    expect(mountChannelLabels().getChannelDescription('stable')).toBe(t('appliance:channel-stable-description'))
  })

  it('has no description for a custom channel', () => {
    expect(mountChannelLabels().getChannelDescription('fix-1234')).toBeUndefined()
  })
})
