<template>
  <UiCard class="package-upgrade-plan-card">
    <UiCardTitle>
      {{ t('os-updates:plan') }}
      <template #description>{{ t('os-updates:plan-description') }}</template>
    </UiCardTitle>

    <UiRichRadioButtonGroup v-model="scope" accent="brand" :label="t('os-updates:what-to-install')" vertical :disabled>
      <UiRichRadioButton v-model="scope" accent="brand" value="all">
        {{ t('os-updates:scope-all', upgradablePackages.length) }}
      </UiRichRadioButton>
      <UiRichRadioButton v-model="scope" accent="brand" value="security">
        {{ t('os-updates:scope-security', securityUpdatePackages.length) }}
      </UiRichRadioButton>
      <UiRichRadioButton v-model="scope" accent="brand" value="selection">
        {{ t('os-updates:scope-selection', selectedPackageNames.length) }}
      </UiRichRadioButton>
    </UiRichRadioButtonGroup>

    <UiRichRadioButtonGroup v-model="how" accent="brand" :label="t('os-updates:how')" vertical :disabled>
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
        <span class="typo-body-bold">{{ t('os-updates:pre-checks') }}</span>
        <UiButton
          v-if="isPlanEnabled"
          accent="brand"
          variant="tertiary"
          size="small"
          left-icon="fa:rotate-left"
          :disabled="isPlanning"
          @click="refreshPlan()"
        >
          {{ t('action:run-again') }}
        </UiButton>
      </div>

      <UiInfo v-if="!isPlanEnabled" accent="muted" wrap>{{ nothingToPlanMessage }}</UiInfo>
      <div v-else-if="isPlanning" class="planning typo-body-regular-small">
        <UiLoader />
        {{ t('os-updates:planning') }}
      </div>
      <UiAlert v-else-if="planError !== undefined" accent="danger">
        <span class="typo-body-bold">{{ t('os-updates:plan-failed') }}</span>
        <template #description>{{ planError.message }}</template>
      </UiAlert>
      <template v-else-if="plan !== undefined">
        <PackageUpgradeChecks :checks="plan.checks" />
        <ul class="summary typo-body-regular-small">
          <li>{{ t('os-updates:plan-upgraded', plan.upgraded.length) }}</li>
          <li v-if="plan.newlyInstalled.length > 0">
            {{ t('os-updates:plan-newly-installed', { packages: plan.newlyInstalled.join(', ') }) }}
          </li>
          <li>{{ t('os-updates:plan-download', { size: formatSize(plan.downloadSize, 1) }) }}</li>
          <li v-if="plan.additionalDiskSpace > 0">
            {{ t('os-updates:plan-disk-space-used', { size: formatSize(plan.additionalDiskSpace, 1) }) }}
          </li>
          <li v-else-if="plan.additionalDiskSpace < 0">
            {{ t('os-updates:plan-disk-space-freed', { size: formatSize(-plan.additionalDiskSpace, 1) }) }}
          </li>
        </ul>
      </template>
    </div>

    <div class="start">
      <UiInfo v-if="how === undefined" accent="warning" wrap>{{ t('os-updates:choose-how') }}</UiInfo>
      <UiButton
        accent="brand"
        variant="primary"
        size="medium"
        :disabled="!canStart"
        :busy="isUpgrading"
        @click="openUpgradeModal()"
      >
        {{ t('action:start-upgrade') }}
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
import { formatSize } from '@core/utils/size.util.ts'
import type { PackageUpgradePlan, UpgradablePackage } from '@vates/types'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type UpgradeScope = 'all' | 'security' | 'selection'

type UpgradeHow = 'reboot-if-needed' | 'no-reboot'

const { upgradablePackages, securityUpdatePackages, selectedPackageNames, disabled } = defineProps<{
  upgradablePackages: UpgradablePackage[]
  securityUpdatePackages: UpgradablePackage[]
  /** the packages checked in the table */
  selectedPackageNames: string[]
  /** the plugin is not loaded: nothing can be planned */
  disabled?: boolean
}>()

const { t } = useI18n()

const scope = ref<UpgradeScope>('all')

// undefined until the user chooses: rebooting the appliance is their call, nothing is picked for them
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

const isPlanEnabled = computed(() => {
  if (disabled) {
    return false
  }
  const packageNames = planPackageNames.value
  return packageNames === undefined ? upgradablePackages.length > 0 : packageNames.length > 0
})

const nothingToPlanMessage = computed(() =>
  scope.value === 'selection' ? t('os-updates:plan-nothing-selected') : t('os-updates:plan-nothing-to-upgrade')
)

const { plan, isPlanning, planError, refreshPlan } = useXoPackageUpgradePlan(planPackageNames, isPlanEnabled)

const upgradeRequest = computed<PackageUpgradeRequest>(() => ({
  packages: planPackageNames.value,
  reboot: reboot.value,
}))

const { run: upgrade, canRun: canUpgrade, isRunning: isUpgrading } = useXoPackageUpgradeJob(upgradeRequest)

// a warning (tasks running) is for the user to weigh, an error would make the upgrade fail
const hasBlockingCheck = computed(() => plan.value?.checks.some(check => check.status === 'error') ?? true)

const canStart = computed(
  () =>
    isPlanEnabled.value &&
    !isPlanning.value &&
    plan.value !== undefined &&
    !hasBlockingCheck.value &&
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
  return open({ props: { ...splitPlannedPackages(currentPlan), reboot: reboot.value } })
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

  .summary {
    margin: 0;
    padding-inline-start: 1.6rem;
    color: var(--color-neutral-txt-secondary);
    overflow-wrap: anywhere;
  }
}
</style>
