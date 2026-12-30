<template>
  <UiHeadBar icon="fa:download">
    {{ t('os-updates') }}
    <template #actions>
      <VtsActionButton
        accent="brand"
        variant="tertiary"
        icon="action:scan"
        :disabled="!isPackageManagerLoaded || isUpgradingPackages"
        :busy="isRefreshing"
        @click="refreshPackages()"
      >
        {{ t('action:check-for-updates') }}
      </VtsActionButton>
    </template>
  </UiHeadBar>
  <VtsContentSidePanel>
    <div class="container">
      <UiAlert v-if="pluginState === 'missing'" accent="danger">
        <span class="typo-body-bold">{{ t('os-updates:plugin-missing', { plugin: PACKAGE_MANAGER_PLUGIN_ID }) }}</span>
        <template #description>{{ t('os-updates:plugin-missing-description') }}</template>
      </UiAlert>
      <UiAlert v-else-if="pluginState === 'unloaded'" accent="warning">
        <span class="typo-body-bold">
          {{ t('os-updates:plugin-not-loaded', { plugin: PACKAGE_MANAGER_PLUGIN_ID }) }}
        </span>
        <template #description>
          <div class="load-plugin">
            <span>{{ t('os-updates:plugin-not-loaded-description') }}</span>
            <div class="load-plugin-actions">
              <UiButton
                accent="brand"
                variant="secondary"
                size="small"
                :disabled="!canLoadPlugin"
                :busy="isLoadingPlugin"
                @click="loadPackageManager()"
              >
                {{ t('action:load-plugin') }}
              </UiButton>
              <UiLink size="small" :to="getPluginRoute(PACKAGE_MANAGER_PLUGIN_ID)">
                {{ t('os-updates:plugin-page') }}
              </UiLink>
            </div>
            <span v-if="loadPluginErrorMessage !== undefined">{{ loadPluginErrorMessage }}</span>
          </div>
        </template>
      </UiAlert>
      <UiAlert v-if="pluginLoadError !== undefined" accent="danger">
        <span class="typo-body-bold">{{ t('os-updates:plugin-load-failed') }}</span>
        <template #description>{{ pluginLoadError }}</template>
      </UiAlert>
      <template v-if="isPackageManagerLoaded">
        <OsUpdatesCard
          :checking="isChecking"
          :check-failed="refreshError !== undefined || hasPackageUpdatesFetchError"
          :check-error-message="refreshError ?? packageUpdatesErrorMessage"
          :updates-listed="areUpdatesListed"
          :package-count="upgradablePackages.length"
          :security-update-count="securityUpdatePackages.length"
          :download-size
          :is-reboot-required
          :reboot-required-packages
          :rebooting="isRequestingReboot || isRebootRequested"
          :reboot-error-message="rebootError"
          :last-checked-at="lastRefreshedAt"
          :last-upgrade-task="lastPackageUpgradeTask"
          @check-again="refreshPackages()"
          @reboot="openRebootModal()"
        />
        <!-- small screens: what to do comes before the list -->
        <div v-if="arePackagesShown" class="main" :class="{ mobile: uiStore.isSmall }">
          <UiCard class="packages">
            <UpgradablePackagesTable
              v-model:selected-package-names="selectedPackageNames"
              :packages="upgradablePackages"
            />
          </UiCard>
          <PackageUpgradePlanCard class="plan" :upgradable-packages :security-update-packages :selected-package-names />
        </div>
      </template>
    </div>

    <template #panel>
      <UpgradablePackageSidePanel :upgradable-package="detailedPackage" @close="detailedPackage = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script setup lang="ts">
import { useXoPluginChangeStateJob } from '@/modules/plugin/jobs/xo-plugin-change-state.job.ts'
import {
  type FrontXoPlugin,
  useXoPluginCollection,
} from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { getPluginRoute, isPluginLoaded } from '@/modules/plugin/utils/xo-plugin.util.ts'
import OsUpdatesCard from '@/modules/xoa/components/card/OsUpdatesCard.vue'
import UpgradablePackageSidePanel from '@/modules/xoa/components/panel/UpgradablePackageSidePanel.vue'
import PackageUpgradePlanCard from '@/modules/xoa/components/plan/PackageUpgradePlanCard.vue'
import UpgradablePackagesTable from '@/modules/xoa/components/UpgradablePackagesTable.vue'
import { useXoLastPackageUpgrade } from '@/modules/xoa/composables/use-xo-last-package-upgrade.composable.ts'
import { useXoPackageRefreshJob } from '@/modules/xoa/jobs/xo-package-refresh.job.ts'
import { useXoServerRebootJob } from '@/modules/xoa/jobs/xo-server-reboot.job.ts'
import { useXoPackageUpdates } from '@/modules/xoa/remote-resources/use-xo-package-updates.ts'
import { getApiErrorMessage } from '@/shared/utils/api-error.util.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import type { UpgradablePackage } from '@vates/types'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const uiStore = useUiStore()

// the routes of the plugin only exist while it is loaded
const PACKAGE_MANAGER_PLUGIN_ID = 'package-manager' as FrontXoPlugin['id']

const { getPluginById, arePluginsReady } = useXoPluginCollection()

const packageManagerPlugin = computed(() =>
  arePluginsReady.value ? getPluginById(PACKAGE_MANAGER_PLUGIN_ID) : undefined
)

type PluginState = 'unknown' | 'missing' | 'unloaded' | 'loaded'

// unknown until the plugins are fetched; missing when xo-server does not have the plugin at all
const pluginState = computed<PluginState>(() => {
  if (!arePluginsReady.value) {
    return 'unknown'
  }
  const plugin = packageManagerPlugin.value
  if (plugin === undefined) {
    return 'missing'
  }
  return isPluginLoaded(plugin) ? 'loaded' : 'unloaded'
})

const isPackageManagerLoaded = computed(() => pluginState.value === 'loaded')

const {
  run: loadPlugin,
  canRun: canLoadPlugin,
  isRunning: isLoadingPlugin,
  errorMessage: loadPluginErrorMessage,
} = useXoPluginChangeStateJob(packageManagerPlugin, true)

function getErrorMessage(error: unknown): string {
  return getApiErrorMessage(error) ?? (error instanceof Error ? error.message : String(error))
}

// what the plugin itself refused at load (e.g. not a Debian-based system), kept until a load succeeds
const pluginLoadError = ref<string | undefined>()

async function loadPackageManager() {
  pluginLoadError.value = undefined
  try {
    await loadPlugin()
  } catch (error) {
    // the plugin's own refusal comes back as the error of the load task
    pluginLoadError.value = getErrorMessage(error)
  }
}

// the route only exists while the plugin is loaded: fetched once it is, here or from the plugins page
const {
  upgradablePackages,
  securityUpdatePackages,
  isRebootRequired,
  rebootRequiredPackages,
  lastRefreshedAt,
  downloadSize,
  arePackageUpdatesReady,
  hasPackageUpdatesFetchError,
  $context,
} = useXoPackageUpdates({ isEnabled: isPackageManagerLoaded })

const packageUpdatesErrorMessage = computed(() => {
  const error = $context.lastError.value
  return getApiErrorMessage(error) ?? error?.message
})

const areUpdatesListed = computed(() => arePackageUpdatesReady.value && !hasPackageUpdatesFetchError.value)

const { lastPackageUpgradeTask, isUpgradingPackages } = useXoLastPackageUpgrade()

// an upgrade changes what is upgradable, whichever session started it
watch(isUpgradingPackages, async (isUpgrading, wasUpgrading) => {
  if (wasUpgrading && !isUpgrading && isPackageManagerLoaded.value) {
    await $context.forceReload()
  }
})

const selectedPackageNames = ref<string[]>([])

// a package which is no longer upgradable cannot stay selected: its row is gone
watch(upgradablePackages, packages => {
  const upgradableNames = new Set(packages.map(pkg => pkg.name))
  selectedPackageNames.value = selectedPackageNames.value.filter(name => upgradableNames.has(name))
})

// the package shown in the side panel
const detailedPackage = useRouteQuery<UpgradablePackage | undefined>('id', {
  toData: name => upgradablePackages.value.find(pkg => pkg.name === name),
  toQuery: pkg => pkg?.name ?? '',
})

const { run: refresh, isRunning: isRefreshing } = useXoPackageRefreshJob()

// the refresh is not a task: its failure (an unreachable mirror…) is only shown here
const refreshError = ref<string | undefined>()

async function refreshPackages() {
  refreshError.value = undefined
  try {
    await refresh()
  } catch (error) {
    refreshError.value = getErrorMessage(error)
  }
}

const isChecking = computed(
  () =>
    isRefreshing.value ||
    $context.isFetching.value ||
    (!arePackageUpdatesReady.value && !hasPackageUpdatesFetchError.value)
)

// nothing to choose from while the list is being made, or changed by an upgrade
const arePackagesShown = computed(
  () => areUpdatesListed.value && !isChecking.value && !isUpgradingPackages.value && upgradablePackages.value.length > 0
)

const { run: reboot, isRunning: isRequestingReboot } = useXoServerRebootJob()

// the server reboots a few seconds after it answered: the reboot must not be requested again meanwhile
const isRebootRequested = ref(false)

const rebootError = ref<string | undefined>()

async function rebootServer() {
  rebootError.value = undefined
  try {
    await reboot()
    isRebootRequested.value = true
  } catch (error) {
    // refused while a package operation is in progress
    rebootError.value = getErrorMessage(error)
  }
}

const { open: openRebootModal } = useOverlay({
  component: () => import('@/modules/xoa/components/modal/ServerRebootModal.vue'),
  events: {
    onConfirm: () => rebootServer(),
    onCancel: true,
  },
})
</script>

<style scoped lang="postcss">
.container {
  height: fit-content;
  gap: 0.8rem;
  margin: 0.8rem;
  display: flex;
  flex-direction: column;

  .load-plugin {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .load-plugin-actions {
    display: flex;
    align-items: center;
    gap: 1.6rem;
  }

  .main {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;

    &.mobile {
      flex-direction: column-reverse;
      align-items: stretch;
    }

    .packages {
      flex: 1;
      min-width: 0;
    }

    .plan {
      flex: none;
      width: 36rem;
    }

    &.mobile .plan {
      width: auto;
    }
  }
}
</style>
