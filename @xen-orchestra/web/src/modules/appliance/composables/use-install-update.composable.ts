import { useXoaChangelogUrl } from '@/modules/appliance/composables/use-xoa-changelog-url.composable.ts'
import { useXoaUpdateChannelLabel } from '@/modules/appliance/composables/use-xoa-update-channel-label.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import type { InstallUpdatePayload } from '@/modules/appliance/form/install-update/use-install-update-form.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoRunningTaskCount } from '@/modules/task/composables/xo-running-task-count.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed } from 'vue'

export function useInstallUpdate() {
  const { channelLabel } = useXoaUpdateChannelLabel()

  const { changelogUrl } = useXoaChangelogUrl()

  const { currentVersion, nextVersion } = useXoaPackages()

  const { pendingTaskCount, isPendingTaskCountKnown } = useXoRunningTaskCount()

  const { upgrade, startUpgrade, snapshotErrorMessage } = useXoaUpgrade()

  const isUpgrading = computed(() => upgrade.value !== undefined)

  const { open } = useOverlay({
    component: () => import('@/modules/appliance/components/drawer/InstallUpdateDrawer.vue'),
    events: {
      onConfirm: (payload: InstallUpdatePayload) => startUpgrade(payload),
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    channel: channelLabel.value,
    changelogUrl: changelogUrl.value,
    currentVersion: currentVersion.value,
    nextVersion: nextVersion.value,
    pendingTaskCount: pendingTaskCount.value,
    isPendingTaskCountKnown: isPendingTaskCountKnown.value,
    snapshotErrorMessage: snapshotErrorMessage.value,
  }))

  function openInstallUpdateDrawer() {
    return open({ props })
  }

  return {
    openInstallUpdateDrawer,
    isUpgrading,
  }
}
