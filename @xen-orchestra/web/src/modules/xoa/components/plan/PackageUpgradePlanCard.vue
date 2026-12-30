<template>
  <UiCard class="package-upgrade-plan-card">
    <UiCardTitle>
      {{ t('os-updates:before-you-start') }}
      <template #description>{{ t('os-updates:before-you-start-description') }}</template>
    </UiCardTitle>

    <UiAlert v-if="hasFailedCheck" accent="danger">
      <span class="typo-body-bold">{{ t('os-updates:upgrade-blocked') }}</span>
      <template #description>{{ t('os-updates:upgrade-blocked-description') }}</template>
    </UiAlert>
    <UiAlert v-else-if="runningTaskCount > 0" accent="warning">
      <span class="typo-body-bold">{{ t('os-updates:tasks-running', runningTaskCount) }}</span>
      <template #description>{{ t('os-updates:tasks-running-description') }}</template>
    </UiAlert>

    <UiRichRadioButtonGroup v-model="scope" accent="brand" :label="t('os-updates:packages-to-upgrade')" vertical>
      <UiRichRadioButton v-model="scope" accent="brand" value="all">
        {{ t('os-updates:scope-all', upgradablePackages.length) }}
      </UiRichRadioButton>
      <UiRichRadioButton v-model="scope" accent="brand" value="security">
        {{ t('os-updates:scope-security', securityUpdatePackages.length) }}
      </UiRichRadioButton>
      <UiRichRadioButton v-if="selectedPackageNames.length > 0" v-model="scope" accent="brand" value="selection">
        {{ t('os-updates:scope-selection', selectedPackageNames.length) }}
      </UiRichRadioButton>
    </UiRichRadioButtonGroup>

    <UiRichRadioButtonGroup v-model="how" accent="brand" :label="t('os-updates:reboot')" vertical>
      <UiRichRadioButton
        v-model="how"
        accent="brand"
        value="reboot-if-needed"
        :tag="t('recommended')"
        :description="t('os-updates:reboot-if-needed-description')"
      >
        {{ t('os-updates:reboot-if-needed') }}
      </UiRichRadioButton>
      <UiRichRadioButton
        v-model="how"
        accent="brand"
        value="no-reboot"
        :description="t('os-updates:no-reboot-description')"
      >
        {{ t('os-updates:no-reboot') }}
      </UiRichRadioButton>
    </UiRichRadioButtonGroup>

    <div class="section">
      <div class="section-title">
        <span class="typo-body-bold">{{ t('checks') }}</span>
        <UiButton
          v-if="isPlanEnabled"
          accent="brand"
          variant="tertiary"
          size="small"
          left-icon="fa:rotate-left"
          :disabled="isPlanning"
          @click="refreshPlan()"
        >
          {{ t('action:check-again') }}
        </UiButton>
      </div>

      <UiInfo v-if="!isPlanEnabled" accent="muted" wrap>{{ t('os-updates:plan-nothing-to-upgrade') }}</UiInfo>
      <div v-else-if="isPlanning" class="planning typo-body-regular-small">
        <UiLoader />
        {{ t('status:checking') }}
      </div>
      <UiAlert v-else-if="planError !== undefined" accent="danger">
        <span class="typo-body-bold">{{ t('os-updates:plan-failed') }}</span>
        <template #description>{{ planError.message }}</template>
      </UiAlert>
      <PackageUpgradeChecks v-else-if="plan !== undefined" :checks="plan.checks" />
    </div>

    <div class="start">
      <UiInfo v-if="how === undefined" accent="warning" wrap>{{ t('os-updates:reboot-option-required') }}</UiInfo>
      <UiButton
        accent="brand"
        variant="primary"
        size="medium"
        :disabled="!canStart"
        :busy="isUpgrading"
        @click="openUpgradeModal()"
      >
        {{ t('action:upgrade') }}
      </UiButton>
    </div>
  </UiCard>
</template>

<script lang="ts" setup>
import PackageUpgradeChecks from '@/modules/xoa/components/plan/PackageUpgradeChecks.vue'
import { useXoPackageUpgradePlan } from '@/modules/xoa/composables/use-xo-package-upgrade-plan.composable.ts'
import { type PackageUpgradeRequest, useXoPackageUpgradeJob } from '@/modules/xoa/jobs/xo-package-upgrade.job.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiRichRadioButton from '@core/components/ui/rich-radio-button/UiRichRadioButton.vue'
import UiRichRadioButtonGroup from '@core/components/ui/rich-radio-button-group/UiRichRadioButtonGroup.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import type { PackageUpgradePlan, UpgradablePackage } from '@vates/types'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

type UpgradeScope = 'all' | 'security' | 'selection'

type UpgradeHow = 'reboot-if-needed' | 'no-reboot'

const { upgradablePackages, securityUpdatePackages, selectedPackageNames } = defineProps<{
  upgradablePackages: UpgradablePackage[]
  securityUpdatePackages: UpgradablePackage[]
  /** the packages checked in the table */
  selectedPackageNames: string[]
}>()

const { t } = useI18n()

const scope = ref<UpgradeScope>('all')

// the selection is only a choice while packages are checked in the table
watch(
  () => selectedPackageNames.length,
  selectedPackageCount => {
    if (selectedPackageCount === 0 && scope.value === 'selection') {
      scope.value = 'all'
    }
  }
)

// undefined until the user chooses: rebooting the server is their call, nothing is picked for them
const how = ref<UpgradeHow | undefined>()

const reboot = computed(() => how.value === 'reboot-if-needed')

// undefined targets all upgradable packages, see the `packages` body field of the plugin
const planPackageNames = computed<string[] | undefined>(() => {
  if (scope.value === 'all') {
    return undefined
  }
  if (scope.value === 'security') {
    return securityUpdatePackages.map(pkg => pkg.name)
  }
  return selectedPackageNames
})

// a scope may hold no package (no security update): there is then nothing to plan
const isPlanEnabled = computed(() => {
  const packageNames = planPackageNames.value
  return packageNames === undefined ? upgradablePackages.length > 0 : packageNames.length > 0
})

const { plan, isPlanning, planError, refreshPlan } = useXoPackageUpgradePlan(planPackageNames, isPlanEnabled)

const upgradeRequest = computed<PackageUpgradeRequest>(() => ({
  packages: planPackageNames.value,
  reboot: reboot.value,
}))

const { run: upgrade, canRun: canUpgrade, isRunning: isUpgrading } = useXoPackageUpgradeJob(upgradeRequest)

// a warning (tasks running) is for the user to weigh, an error would make the upgrade fail
const hasFailedCheck = computed(() => plan.value?.checks.some(check => check.status === 'error') ?? false)

// the tasks a reboot would interrupt, see the `running-tasks` check
const runningTaskCount = computed(() => {
  for (const check of plan.value?.checks ?? []) {
    if (check.id === 'running-tasks') {
      return check.count
    }
  }
  return 0
})

const canStart = computed(
  () =>
    isPlanEnabled.value &&
    !isPlanning.value &&
    plan.value !== undefined &&
    !hasFailedCheck.value &&
    how.value !== undefined &&
    canUpgrade.value
)

const { open } = useOverlay({
  component: () => import('@/modules/xoa/components/modal/PackageUpgradeModal.vue'),
  events: {
    onConfirm: () => upgrade({ detached: true }),
    onCancel: true,
  },
})

// the packages the user chose, split from the ones the upgrade adds on its own (dependencies)
function splitPlannedPackages(currentPlan: PackageUpgradePlan) {
  const chosenNames = new Set(planPackageNames.value ?? upgradablePackages.map(pkg => pkg.name))
  const chosenPackages = currentPlan.upgraded.filter(name => chosenNames.has(name))
  const dependencyPackages = [
    ...currentPlan.upgraded.filter(name => !chosenNames.has(name)),
    ...currentPlan.newlyInstalled,
  ]
  return { chosenPackages, dependencyPackages }
}

function openUpgradeModal() {
  const currentPlan = plan.value
  if (currentPlan === undefined) {
    return
  }
  const { chosenPackages, dependencyPackages } = splitPlannedPackages(currentPlan)
  return open({
    props: {
      packageCount: chosenPackages.length,
      dependencyPackages,
      downloadSize: currentPlan.downloadSize,
      additionalDiskSpace: currentPlan.additionalDiskSpace,
      reboot: reboot.value,
    },
  })
}
</script>

<style lang="postcss" scoped>
.package-upgrade-plan-card {
  .section {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .section-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
  }

  .planning {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    color: var(--color-neutral-txt-secondary);
  }

  .start {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
