import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { UpgradablePackage } from '@vates/types'
import { computed } from 'vue'

export type XoPackageUpdates = {
  packages: UpgradablePackage[]
  isRebootRequired: boolean
  /** the upgraded packages which need the reboot */
  rebootRequiredPackages: string[]
  /** when the plugin last refreshed the package indexes, undefined before its first refresh */
  lastRefreshedAt: number | undefined
  /** bytes to download to upgrade all the packages, undefined when their upgrade cannot be planned */
  downloadSize: number | undefined
}

// served by the `package-manager` plugin
export const useXoPackageUpdates = defineRemoteResource({
  url: `${BASE_URL}/plugins/package-manager/updates`,
  initialData: (): XoPackageUpdates => ({
    packages: [],
    isRebootRequired: false,
    rebootRequiredPackages: [],
    lastRefreshedAt: undefined,
    downloadSize: undefined,
  }),
  // listing calls apt on the server: only reload after a refresh or an upgrade
  pollingIntervalMs: false,
  // the default merge would mutate `packages` in place (same reference, not reactive) and never shrink it
  onDataReceived: async (updates, receivedUpdates: XoPackageUpdates) => {
    updates.value = receivedUpdates
  },
  state: (updates, context) => ({
    upgradablePackages: computed(() => updates.value.packages),
    securityUpdatePackages: computed(() => updates.value.packages.filter(pkg => pkg.isSecurityUpdate)),
    isRebootRequired: computed(() => updates.value.isRebootRequired),
    rebootRequiredPackages: computed(() => updates.value.rebootRequiredPackages),
    lastRefreshedAt: computed(() => updates.value.lastRefreshedAt),
    downloadSize: computed(() => updates.value.downloadSize),
    arePackageUpdatesReady: context.isReady,
    hasPackageUpdatesFetchError: context.hasError,
  }),
})
