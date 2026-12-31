import { useEditUpdateSettings } from '@/modules/appliance/composables/use-edit-update-settings.composable.ts'
import {
  type EditUpdateSettingsPayload,
  useXoaUpdateSettingsEditJob,
} from '@/modules/appliance/jobs/xoa-update-settings-edit.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { useXoaUpdateChannels } from '@/modules/appliance/remote-resources/use-xoa-update-channels.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { flushPromises } from '@vue/test-utils'
import { type Ref, ref } from 'vue'

type EditUpdateSettingsDrawerOverlay = {
  events: {
    onConfirm: (payload: EditUpdateSettingsPayload) => unknown
    onCancel: true
  }
}

const editJob = createJobStub(useXoaUpdateSettingsEditJob)

const channelResource = mockedExport(useXoaUpdateChannel)

const channelsResource = mockedExport(useXoaUpdateChannels)

const packagesResource = mockedExport(useXoaPackages)

const reloadChannel = vi.fn()

const checkUpdates = vi.fn()

mockOverlay()

const PAYLOAD: EditUpdateSettingsPayload = { channel: 'latest' }

beforeEach(() => {
  editJob.reset()
  overlayMock.reset()

  reloadChannel.mockReset()
  reloadChannel.mockResolvedValue(undefined)
  channelResource.mockReturnValue({ channel: ref('stable'), isChannelReady: ref(true), reloadChannel })

  channelsResource.mockReturnValue({ channels: ref(['latest', 'stable']), areChannelsReady: ref(true) })

  checkUpdates.mockReset()
  checkUpdates.mockResolvedValue(undefined)
  packagesResource.mockReturnValue({ checkUpdates })

  silenceConsoleError()
})

function mountEditUpdateSettings() {
  return mountComposable(() => useEditUpdateSettings()).wrapper.vm
}

function getDrawer() {
  return overlayMock.getOverlay<EditUpdateSettingsDrawerOverlay>()
}

async function confirmDrawer(payload: EditUpdateSettingsPayload) {
  const response = getDrawer().events.onConfirm(payload)
  await flushPromises()

  return response
}

function findEditPayload() {
  const [payload] = editJob.use.mock.calls[0] as [Ref<EditUpdateSettingsPayload | undefined>]

  return payload.value
}

describe('job', () => {
  it('exposes whether the update settings are being edited', () => {
    editJob.setState({ isRunning: true })

    expect(mountEditUpdateSettings().isEditingUpdateSettings).toBe(true)
  })
})

describe('areUpdateSettingsReady', () => {
  it('is true once the current channel and the channels are loaded', () => {
    expect(mountEditUpdateSettings().areUpdateSettingsReady).toBe(true)
  })

  it('is false while the current channel is loading', () => {
    channelResource.mockReturnValue({ channel: ref(undefined), isChannelReady: ref(false), reloadChannel })

    expect(mountEditUpdateSettings().areUpdateSettingsReady).toBe(false)
  })

  it('is false while the channels are loading', () => {
    channelsResource.mockReturnValue({ channels: ref([]), areChannelsReady: ref(false) })

    expect(mountEditUpdateSettings().areUpdateSettingsReady).toBe(false)
  })
})

describe('openEditUpdateSettingsDrawer', () => {
  it('opens the drawer with the current channel and the channels of the appliance', () => {
    mountEditUpdateSettings().openEditUpdateSettingsDrawer()

    expect(getDrawer().open).toHaveBeenCalledWith({
      props: expect.objectContaining({ channel: 'stable', channels: ['latest', 'stable'] }),
    })
  })
})

describe('drawer', () => {
  it('has no payload before the drawer is confirmed', () => {
    mountEditUpdateSettings()

    expect(findEditPayload()).toBeUndefined()
  })

  it('closes the drawer when it is cancelled', () => {
    mountEditUpdateSettings()

    expect(getDrawer().events.onCancel).toBe(true)
  })

  it('saves the confirmed settings, reloads the channel and checks the updates', async () => {
    editJob.run.mockImplementation(async () => expect(findEditPayload()).toEqual(PAYLOAD))
    mountEditUpdateSettings()

    await confirmDrawer(PAYLOAD)

    expect(editJob.run).toHaveBeenCalledOnce()
    expect(reloadChannel).toHaveBeenCalledOnce()
    expect(checkUpdates).toHaveBeenCalledOnce()
  })

  it('closes the drawer once the settings are saved', async () => {
    mountEditUpdateSettings()

    expect(await confirmDrawer(PAYLOAD)).toBeUndefined()
  })

  it('closes the drawer when the save fails', async () => {
    editJob.run.mockRejectedValue(new Error('channel must not be empty'))
    mountEditUpdateSettings()

    expect(await confirmDrawer(PAYLOAD)).toBeUndefined()
  })

  it('still reloads the channel and checks the updates when the save fails', async () => {
    editJob.run.mockRejectedValue(new Error('channel must not be empty'))
    mountEditUpdateSettings()

    await confirmDrawer(PAYLOAD)

    expect(reloadChannel).toHaveBeenCalledOnce()
    expect(checkUpdates).toHaveBeenCalledOnce()
  })
})
