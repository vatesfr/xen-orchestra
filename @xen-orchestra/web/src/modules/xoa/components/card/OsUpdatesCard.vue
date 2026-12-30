<template>
  <UiCard class="os-updates-card">
    <UiCardTitle>
      {{ t('updates') }}
      <template v-if="statusTag !== undefined" #info>
        <UiTag :accent="statusTag.accent" variant="secondary">{{ statusTag.label }}</UiTag>
      </template>
      <template v-if="checking || lastCheckDate !== undefined" #description>
        <span v-if="checking">{{ t('status:checking') }}</span>
        <I18nT v-else keypath="os-updates:last-check" scope="global" tag="span">
          <template #date>
            <code>{{ lastCheckDate }}</code>
          </template>
        </I18nT>
      </template>
    </UiCardTitle>

    <div v-if="runningUpgradeTask !== undefined" class="activity">
      <UiLoader class="loader" />
      <div class="text">
        <span class="typo-h4">{{ t('os-updates:upgrade-in-progress') }}</span>
        <span class="secondary typo-body-regular-small">
          {{ t('os-updates:upgrade-started', { date: formatDateTime(runningUpgradeTask.start) }) }}
        </span>
        <span class="secondary typo-body-regular-small">{{ t('os-updates:upgrade-track-in-tasks') }}</span>
        <UiProgressBar accent="info" :fill-width="`${upgradeProgress}%`" :legend="upgradeLegend" />
      </div>
    </div>

    <div v-else-if="checking" class="activity">
      <UiLoader class="loader" />
      <span class="typo-h4" role="status">{{ t('status:checking') }}</span>
    </div>

    <template v-else>
      <UiAlert v-if="checkFailed" accent="danger">
        <span class="typo-body-bold">{{ t('os-updates:check-failed') }}</span>
        <template #description>
          <div class="alert-description">
            <span v-if="checkErrorMessage !== undefined">{{ checkErrorMessage }}</span>
            <span>{{ t('os-updates:check-failed-description') }}</span>
            <UiButton accent="brand" size="small" variant="secondary" @click="emit('checkAgain')">
              {{ t('action:check-again') }}
            </UiButton>
          </div>
        </template>
      </UiAlert>

      <UiAlert v-if="failedUpgradeTask !== undefined" accent="danger">
        <span class="typo-body-bold">{{ t('os-updates:upgrade-failed') }}</span>
        <template #description>
          <div class="alert-description">
            <span v-if="upgradeErrorMessage !== undefined">{{ upgradeErrorMessage }}</span>
            <span>{{ t('os-updates:upgrade-failed-description') }}</span>
            <UiLink size="small" :to="getTaskRoute(failedUpgradeTask.id)">{{ t('action:see-task') }}</UiLink>
          </div>
        </template>
      </UiAlert>

      <UiAlert v-if="isRebootRequired" accent="warning">
        <span class="typo-body-bold">{{ t('os-updates:reboot-required') }}</span>
        <template #description>
          <div class="alert-description">
            <span v-if="rebootRequiredPackages.length > 0">
              {{
                t(
                  'os-updates:reboot-required-packages',
                  { packages: rebootRequiredPackages.join(', ') },
                  rebootRequiredPackages.length
                )
              }}
            </span>
            <span>{{ t('os-updates:reboot-unavailability') }}</span>
            <UiButton accent="brand" size="small" variant="secondary" :busy="rebooting" @click="emit('reboot')">
              {{ t('action:reboot-server') }}
            </UiButton>
            <UiInfo v-if="rebootErrorMessage !== undefined" accent="danger" wrap>{{ rebootErrorMessage }}</UiInfo>
          </div>
        </template>
      </UiAlert>

      <!-- no figure when the updates could not be listed: 0 would read as "nothing to install" -->
      <div v-if="updatesListed" class="status" :class="{ mobile: uiStore.isSmall, 'up-to-date': isUpToDate }">
        <VtsStateHeroIllustration v-if="isUpToDate" class="illustration" type="all-done" />
        <div class="content">
          <div v-if="isUpToDate" class="title">
            <span class="typo-h3">{{ t('os-updates:packages-up-to-date') }}</span>
            <span class="secondary typo-body-regular">{{ t('os-updates:no-updates-available') }}</span>
          </div>
          <div class="rows">
            <template v-if="!isUpToDate">
              <VtsCardRowKeyValue>
                <template #key>{{ t('os-updates:updates-available') }}</template>
                <template #value>{{ updatesAvailable }}</template>
              </VtsCardRowKeyValue>
              <VtsCardRowKeyValue>
                <template #key>{{ t('os-updates:security-updates') }}</template>
                <template #value>{{ securityUpdateCount }}</template>
              </VtsCardRowKeyValue>
            </template>
            <VtsCardRowKeyValue>
              <template #key>{{ t('os-updates:reboot') }}</template>
              <template #value>
                <UiInfo :accent="isRebootRequired ? 'warning' : 'success'" size="small">
                  {{ isRebootRequired ? t('os-updates:required') : t('os-updates:not-required') }}
                </UiInfo>
              </template>
            </VtsCardRowKeyValue>
            <VtsCardRowKeyValue>
              <template #key>{{ t('os-updates:last-upgrade') }}</template>
              <template #value>
                <UiInfo v-if="lastUpgrade !== undefined" :accent="lastUpgrade.accent" size="small">
                  {{ lastUpgrade.label }}
                </UiInfo>
                <template v-else>{{ t('os-updates:no-upgrade-yet') }}</template>
              </template>
            </VtsCardRowKeyValue>
          </div>
        </div>
      </div>
    </template>
  </UiCard>
</template>

<script lang="ts" setup>
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getTaskAccents, getTaskRoute } from '@/modules/task/utils/xo-task.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsStateHeroIllustration from '@core/components/state-hero/VtsStateHeroIllustration.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiProgressBar, { type ProgressBarLegend } from '@core/components/ui/progress-bar/UiProgressBar.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { formatSize } from '@core/utils/size.util.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'

const {
  checking,
  checkFailed,
  updatesListed,
  packageCount,
  downloadSize,
  isRebootRequired,
  lastCheckedAt,
  lastUpgradeTask,
} = defineProps<{
  /** the package indexes are being refreshed, or the updates listed */
  checking: boolean
  checkFailed: boolean
  /** what the server answered when the check failed */
  checkErrorMessage?: string
  /** false when the updates could not be listed at all: the counts below are then meaningless */
  updatesListed: boolean
  packageCount: number
  securityUpdateCount: number
  /** bytes to download to upgrade all the packages */
  downloadSize?: number
  isRebootRequired: boolean
  /** the upgraded packages which need the reboot */
  rebootRequiredPackages: string[]
  /** a reboot of the server has been requested */
  rebooting: boolean
  rebootErrorMessage?: string
  lastCheckedAt?: number
  lastUpgradeTask?: FrontXoTask
}>()

const emit = defineEmits<{
  checkAgain: []
  reboot: []
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const lastCheckDate = computed(() => (lastCheckedAt === undefined ? undefined : formatDateTime(lastCheckedAt)))

const runningUpgradeTask = computed(() => (lastUpgradeTask?.status === 'pending' ? lastUpgradeTask : undefined))

const failedUpgradeTask = computed(() => (lastUpgradeTask?.status === 'failure' ? lastUpgradeTask : undefined))

type UpdatesStatus = 'upgrading' | 'unknown' | 'failed' | 'reboot-required' | 'upgrade-available' | 'up-to-date'

// what the card is about, by priority: only one is told by the tag
const status = computed<UpdatesStatus>(() => {
  if (runningUpgradeTask.value !== undefined) {
    return 'upgrading'
  }
  if (checking || checkFailed || !updatesListed) {
    return 'unknown'
  }
  if (failedUpgradeTask.value !== undefined) {
    return 'failed'
  }
  if (isRebootRequired) {
    return 'reboot-required'
  }
  return packageCount > 0 ? 'upgrade-available' : 'up-to-date'
})

const statusTag = computed<{ label: string; accent: TagAccent } | undefined>(() => {
  switch (status.value) {
    case 'upgrading':
      return { label: t('in-progress'), accent: 'info' }
    case 'failed':
      return { label: t('failed'), accent: 'danger' }
    case 'reboot-required':
      return { label: t('os-updates:reboot-required'), accent: 'warning' }
    case 'upgrade-available':
      return { label: t('os-updates:upgrade-available'), accent: 'info' }
    case 'up-to-date':
      return { label: t('up-to-date'), accent: 'success' }
    default:
      return undefined
  }
})

const isUpToDate = computed(() => status.value === 'up-to-date')

// a percentage, see the `upgrade packages` task of the package-manager plugin
const upgradeProgress = computed(() => Math.round(runningUpgradeTask.value?.properties.progress ?? 0))

// the plugin tells the step of each package as an info of the task: the last one is the current one
const upgradeLegend = computed<ProgressBarLegend>(() => ({
  label: runningUpgradeTask.value?.infos?.at(-1)?.message ?? t('in-progress'),
  value: t('n-percent', { n: upgradeProgress.value }),
}))

const upgradeErrorMessage = computed(() => {
  const message = failedUpgradeTask.value?.result?.message
  return typeof message === 'string' ? message : undefined
})

const updatesAvailable = computed(() =>
  downloadSize === undefined || packageCount === 0
    ? String(packageCount)
    : t('os-updates:n-with-download-size', { n: packageCount, size: formatSize(downloadSize, 1) })
)

const lastUpgrade = computed<{ label: string; accent: InfoAccent } | undefined>(() => {
  if (lastUpgradeTask === undefined) {
    return undefined
  }
  return {
    accent: getTaskAccents(lastUpgradeTask.status).statusAccent,
    label: t('os-updates:last-upgrade-status', {
      status: t(lastUpgradeTask.status),
      date: formatDateTime(lastUpgradeTask.end ?? lastUpgradeTask.start),
    }),
  }
})
</script>

<style lang="postcss" scoped>
.os-updates-card {
  .activity {
    display: flex;
    align-items: center;
    gap: 2.4rem;
  }

  .loader {
    flex-shrink: 0;
    font-size: 6.4rem;
    color: var(--color-brand-txt-base);
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    flex: 1;
    min-width: 0;
  }

  .secondary {
    color: var(--color-neutral-txt-secondary);
  }

  .alert-description {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.8rem;
  }

  .status {
    display: flex;
    align-items: center;
    gap: 2.4rem;

    &.mobile {
      flex-direction: column;
    }

    /* no illustration to centre the figures under: they start at the left edge like the title of the card */
    &.mobile:not(.up-to-date) {
      align-items: stretch;
    }
  }

  .illustration {
    flex: none;
    width: 18rem;
    height: 18rem;
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    flex: 1;
    min-width: 0;
  }

  .title {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  /* 4 figures in 2 columns, filled column by column */
  .rows {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(2, auto);
    grid-auto-flow: column;
    gap: 0.8rem 2.4rem;
  }

  .status.up-to-date .rows,
  .status.mobile .rows {
    display: flex;
    flex-direction: column;
  }
}
</style>
