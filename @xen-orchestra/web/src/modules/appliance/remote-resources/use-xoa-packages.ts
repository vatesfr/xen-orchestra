import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import { isAppliancePackageOutdated } from '@/modules/appliance/utils/appliance-package.util.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed, ref, watch } from 'vue'

const XOA_PACKAGE_NAME = 'xen-orchestra'

const XOA_UPDATER_PACKAGE_NAME = 'xoa-updater'

const UPDATES_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000

type XoaPackage = {
  name: string
  version?: string
  installedVersion?: string
}

function toAppliancePackage(xoaPackage: XoaPackage): AppliancePackage {
  return {
    name: xoaPackage.name,
    installedVersion: xoaPackage.installedVersion,
    availableVersion: xoaPackage.version,
  }
}

export const useXoaPackages = defineRemoteResource({
  url: `${BASE_URL}/plugins/xoa/packages`,
  cacheExpirationMs: false,
  pollingIntervalMs: UPDATES_CHECK_INTERVAL_MS,
  initialData: () => undefined as { packages: XoaPackage[] } | undefined,
  onDataReceived: async (data, receivedData) => {
    data.value = receivedData
  },
  state: (data, context) => {
    const allPackages = computed(() => {
      if (data.value === undefined) {
        return []
      }

      if (context.hasError.value) {
        return []
      }

      return data.value.packages.map(toAppliancePackage)
    })

    const hasUpdates = computed(() => allPackages.value.some(isAppliancePackageOutdated))

    const xoaPackage = computed(() =>
      allPackages.value.find(appliancePackage => appliancePackage.name === XOA_PACKAGE_NAME)
    )

    const updaterPackage = computed(() =>
      allPackages.value.find(appliancePackage => appliancePackage.name === XOA_UPDATER_PACKAGE_NAME)
    )

    // xoa-updater upgrades itself in a dedicated upgrade, before the other packages
    const isUpdaterOutdated = computed(() => {
      if (updaterPackage.value === undefined) {
        return false
      }

      return isAppliancePackageOutdated(updaterPackage.value)
    })

    const packages = computed(() =>
      allPackages.value.filter(appliancePackage => appliancePackage.name !== XOA_PACKAGE_NAME)
    )

    const currentVersion = computed(() => xoaPackage.value?.installedVersion)

    const nextVersion = computed(() => xoaPackage.value?.availableVersion)

    // TEMP: until there is a registration route, any error of the check means "not registered": the 409 sent when it
    // is not registered cannot be told apart, the remote resource does not keep the status of a failed request
    const isRegistered = computed(() => !context.hasError.value)

    // timestamp of the last successful check, done by this browser tab
    const lastCheckedAt = ref<number>()

    watch(context.isFetching, (isFetching, wasFetching) => {
      if (isFetching || !wasFetching) {
        return
      }

      if (context.hasError.value) {
        return
      }

      lastCheckedAt.value = Date.now()
    })

    return {
      packages,
      hasUpdates,
      isUpdaterOutdated,
      currentVersion,
      nextVersion,
      isRegistered,
      lastCheckedAt,
      isCheckingUpdates: context.isFetching,
      checkUpdates: context.forceReload,
    }
  },
})
