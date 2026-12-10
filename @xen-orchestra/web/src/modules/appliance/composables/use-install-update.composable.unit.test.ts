import { useInstallUpdate } from '@/modules/appliance/composables/use-install-update.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import type { InstallUpdatePayload } from '@/modules/appliance/form/install-update/use-install-update-form.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import { useXoRunningTaskCount } from '@/modules/task/composables/xo-running-task-count.composable.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

type InstallUpdateDrawerOverlay = {
  events: {
    onConfirm: (payload: InstallUpdatePayload) => unknown
    onCancel: true
  }
}

const xoaUpgradeComposable = mockedExport(useXoaUpgrade)

const upgrade = ref<ApplianceUpgrade | undefined>()

const startUpgrade = vi.fn()

const snapshotErrorMessage = ref<string | undefined>()

const channelResource = mockedExport(useXoaUpdateChannel)

const channel = ref<string | undefined>()

const packagesResource = mockedExport(useXoaPackages)

const runningTaskCountComposable = mockedExport(useXoRunningTaskCount)

const pendingTaskCount = ref(0)

const isPendingTaskCountKnown = ref(true)

mockOverlay()

const VERSIONS = { channel: 'stable', currentVersion: '5.100.0', nextVersion: '5.101.0' }

beforeEach(() => {
  overlayMock.reset()

  upgrade.value = undefined
  startUpgrade.mockReset()
  snapshotErrorMessage.value = undefined
  xoaUpgradeComposable.mockReturnValue({ upgrade, startUpgrade, snapshotErrorMessage })

  channel.value = VERSIONS.channel
  channelResource.mockReturnValue({ channel })

  packagesResource.mockReturnValue({
    currentVersion: ref(VERSIONS.currentVersion),
    nextVersion: ref(VERSIONS.nextVersion),
  })

  pendingTaskCount.value = 0
  isPendingTaskCountKnown.value = true
  runningTaskCountComposable.mockReturnValue({ pendingTaskCount, isPendingTaskCountKnown })
})

function mountInstallUpdate() {
  return mountComposable(() => useInstallUpdate()).wrapper.vm
}

function getDrawer() {
  return overlayMock.getOverlay<InstallUpdateDrawerOverlay>()
}

describe('openInstallUpdateDrawer', () => {
  it('opens the drawer with the versions', () => {
    mountInstallUpdate().openInstallUpdateDrawer()

    expect(getDrawer().open).toHaveBeenCalledWith({
      props: expect.objectContaining({ ...VERSIONS, channel: t('appliance:channel-stable') }),
    })
  })

  it('links the drawer to the release of the channel in the changelog', () => {
    mountInstallUpdate().openInstallUpdateDrawer()

    expect(getDrawer().open).toHaveBeenCalledWith({
      props: expect.objectContaining({ changelogUrl: `${XO_LINKS.CHANGELOG}#stable` }),
    })
  })

  it('names the channel as unknown while it is not known', () => {
    channel.value = undefined

    mountInstallUpdate().openInstallUpdateDrawer()

    expect(getDrawer().open).toHaveBeenCalledWith({ props: expect.objectContaining({ channel: t('unknown') }) })
  })

  it('tells the drawer how many tasks are running', () => {
    pendingTaskCount.value = 3
    isPendingTaskCountKnown.value = false

    mountInstallUpdate().openInstallUpdateDrawer()

    expect(getDrawer().open).toHaveBeenCalledWith({
      props: expect.objectContaining({ pendingTaskCount: 3, isPendingTaskCountKnown: false }),
    })
  })

  it('tells the drawer why the snapshot cannot be taken', () => {
    snapshotErrorMessage.value = 'The XOA VM is unknown'

    mountInstallUpdate().openInstallUpdateDrawer()

    expect(getDrawer().open).toHaveBeenCalledWith({
      props: expect.objectContaining({ snapshotErrorMessage: 'The XOA VM is unknown' }),
    })
  })
})

describe('drawer', () => {
  it('closes the drawer when it is cancelled', () => {
    mountInstallUpdate()

    expect(getDrawer().events.onCancel).toBe(true)
  })

  it('starts the upgrade with the confirmed payload, without waiting for it', () => {
    mountInstallUpdate()

    expect(getDrawer().events.onConfirm({ snapshot: true })).toBeUndefined()
    expect(startUpgrade).toHaveBeenCalledWith({ snapshot: true })
  })
})

describe('isUpgrading', () => {
  it('is false while nothing is being installed', () => {
    expect(mountInstallUpdate().isUpgrading).toBe(false)
  })

  it('is true while an update is being installed', () => {
    upgrade.value = { phase: 'snapshot' }

    expect(mountInstallUpdate().isUpgrading).toBe(true)
  })
})
