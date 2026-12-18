<template>
  <UiHeadBar icon="fa:download">
    {{ t('os-updates') }}
    <template #actions>
      <UiButton
        accent="brand"
        variant="secondary"
        size="medium"
        left-icon="fa:rotate-left"
        :disabled="!isPackageManagerLoaded || !canRefresh"
        :busy="isRefreshing"
        @click="refreshPackages()"
      >
        {{ t('action:update') }}
      </UiButton>
    </template>
  </UiHeadBar>
  <div class="container">
    <div v-if="isPackageManagerLoaded" class="status-line typo-body-regular-small">
      <VtsInlineParts separator="bullet">
        <span v-if="lastRefreshedAt === undefined">{{ t('os-updates:never-refreshed') }}</span>
        <span v-else>{{ t('os-updates:last-refresh', { timeAgo: lastRefreshTimeAgo }) }}</span>
        <span>{{ t('os-updates:automatic-refresh', { hours: REFRESH_INTERVAL_HOURS }) }}</span>
        <span v-if="lastPackageUpgradeTask === undefined">{{ t('os-updates:no-upgrade-yet') }}</span>
        <span v-else class="last-upgrade">
          {{ t('os-updates:last-upgrade', { date: formatDateTime(lastPackageUpgradeTask.start) }) }}
          <UiTag :accent="lastUpgradeStatus.accent" variant="secondary">{{ lastUpgradeStatus.label }}</UiTag>
          <UiLink size="small" :to="getTaskRoute(lastPackageUpgradeTask.id)">{{ t('os-updates:view-task') }}</UiLink>
        </span>
        <UiLink size="small" :to="PACKAGE_UPGRADE_HISTORY_ROUTE">{{ t('os-updates:history') }}</UiLink>
      </VtsInlineParts>
    </div>
    <UiAlert v-if="pluginState === 'missing'" accent="danger">
      <span class="typo-body-bold">{{ t('os-updates:plugin-missing', { plugin: PACKAGE_MANAGER_PLUGIN_ID }) }}</span>
      <template #description>{{ t('os-updates:plugin-missing-description') }}</template>
    </UiAlert>
    <UiAlert v-else-if="pluginState === 'unloaded'" accent="warning">
      <span class="typo-body-bold">{{ t('os-updates:plugin-not-loaded', { plugin: PACKAGE_MANAGER_PLUGIN_ID }) }}</span>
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
    <UiAlert v-if="refreshError !== undefined" accent="danger">
      <span class="typo-body-bold">{{ t('os-updates:refresh-failed') }}</span>
      <template #description>{{ refreshError }}</template>
    </UiAlert>
    <UiAlert v-if="isPackageManagerLoaded && hasPackageUpdatesFetchError" accent="danger">
      <span class="typo-body-bold">{{ t('os-updates:updates-fetch-failed') }}</span>
      <template #description>{{ packageUpdatesErrorMessage }}</template>
    </UiAlert>
    <template v-if="isPackageManagerLoaded">
      <OsUpdatesSummary
        v-if="arePackageUpdatesReady && !hasPackageUpdatesFetchError"
        :package-count="upgradablePackages.length"
        :security-update-count="securityUpdatePackages.length"
        :is-reboot-required="isRebootRequired"
        :reboot-required-packages="rebootRequiredPackages"
      />
      <div class="main" :class="{ mobile: uiStore.isSmall }">
        <UiCard class="packages">
          <UpgradablePackagesTable
            v-model:selected-package-names="selectedPackageNames"
            :packages="upgradablePackages"
            :busy="!arePackageUpdatesReady"
            :error="hasPackageUpdatesFetchError"
          />
        </UiCard>
        <PackageUpgradePlanCard
          class="plan"
          :upgradable-packages="upgradablePackages"
          :security-update-packages="securityUpdatePackages"
          :selected-package-names="selectedPackageNames"
          :disabled="!arePackageUpdatesReady || hasPackageUpdatesFetchError"
        />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useXoPluginChangeStateJob } from '@/modules/plugin/jobs/xo-plugin-change-state.job.ts'
import {
  type FrontXoPlugin,
  useXoPluginCollection,
} from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { getPluginRoute, isPluginLoaded } from '@/modules/plugin/utils/xo-plugin.util.ts'
import { getTaskRoute } from '@/modules/task/utils/xo-task.util.ts'
import PackageUpgradePlanCard from '@/modules/xoa/components/plan/PackageUpgradePlanCard.vue'
import OsUpdatesSummary from '@/modules/xoa/components/summary/OsUpdatesSummary.vue'
import UpgradablePackagesTable from '@/modules/xoa/components/UpgradablePackagesTable.vue'
import {
  PACKAGE_UPGRADE_HISTORY_ROUTE,
  useXoLastPackageUpgrade,
} from '@/modules/xoa/composables/use-xo-last-package-upgrade.composable.ts'
import { useXoPackageRefreshJob } from '@/modules/xoa/jobs/xo-package-refresh.job.ts'
import { useXoPackageUpdates } from '@/modules/xoa/remote-resources/use-xo-package-updates.ts'
import { getApiErrorMessage } from '@/shared/utils/api-error.util.ts'
import VtsInlineParts from '@core/components/inline-parts/VtsInlineParts.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { useTimeAgo } from '@core/composables/locale-time-ago.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const uiStore = useUiStore()

// the routes of the plugin only exist while it is loaded
const PACKAGE_MANAGER_PLUGIN_ID = 'package-manager' as FrontXoPlugin['id']

// the cadence of the plugin, shown as a fact: it is not configurable
const REFRESH_INTERVAL_HOURS = 12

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

// what the plugin itself refused at load (e.g. not a Debian-based system), kept until a load succeeds
const pluginLoadError = ref<string | undefined>()

async function loadPackageManager() {
  pluginLoadError.value = undefined
  try {
    await loadPlugin()
  } catch (error) {
    // the plugin's own refusal comes back as the error of the load task
    pluginLoadError.value = getApiErrorMessage(error) ?? (error instanceof Error ? error.message : String(error))
  }
}

// the route only exists while the plugin is loaded: fetched once it is, here or from the plugins page
const {
  upgradablePackages,
  securityUpdatePackages,
  isRebootRequired,
  rebootRequiredPackages,
  lastRefreshedAt,
  arePackageUpdatesReady,
  hasPackageUpdatesFetchError,
  $context,
} = useXoPackageUpdates({ isEnabled: isPackageManagerLoaded })

const packageUpdatesErrorMessage = computed(() => {
  const error = $context.lastError.value
  return getApiErrorMessage(error) ?? error?.message
})

// only shown when defined
const lastRefreshTimeAgo = useTimeAgo(() => lastRefreshedAt.value ?? 0)

const { lastPackageUpgradeTask } = useXoLastPackageUpgrade()

const lastUpgradeStatus = computed<{ label: string; accent: TagAccent }>(() => {
  switch (lastPackageUpgradeTask.value?.status) {
    case 'success':
      return { label: t('success'), accent: 'success' }
    case 'pending':
      return { label: t('pending'), accent: 'info' }
    case 'interrupted':
      return { label: t('interrupted'), accent: 'warning' }
    default:
      return { label: t('failure'), accent: 'danger' }
  }
})

const selectedPackageNames = ref<string[]>([])

const { run: refresh, canRun: canRefresh, isRunning: isRefreshing } = useXoPackageRefreshJob()

// the refresh is not a task: its failure (an unreachable mirror…) is only shown here
const refreshError = ref<string | undefined>()

async function refreshPackages() {
  refreshError.value = undefined
  try {
    await refresh()
  } catch (error) {
    refreshError.value = getApiErrorMessage(error) ?? (error instanceof Error ? error.message : String(error))
  }
}
</script>

<style scoped lang="postcss">
.container {
  height: fit-content;
  gap: 0.8rem;
  margin: 0.8rem;
  display: flex;
  flex-direction: column;

  /* inline so the parts wrap like text: the head bar's status slot is for a short status and would not shrink */
  .status-line {
    color: var(--color-neutral-txt-secondary);
    padding-inline: 0.8rem;
    line-height: 2.4rem;
  }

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
      flex-direction: column;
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

.last-upgrade {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
</style>
