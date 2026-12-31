<template>
  <div class="pool-updates-host">
    <div class="host">
      <VtsObjectIcon type="host" size="medium" />
      <UiLink :to="{ name: '/host/[id]/dashboard', params: { id: hostId } }" size="medium">
        {{ getHostById(hostId)?.name_label ?? hostId }}
      </UiLink>
      <UiTag :accent="status.accent" variant="secondary">
        {{ status.label }}
      </UiTag>
    </div>
    <ul class="steps">
      <li v-for="step in steps" :key="step.id" class="step">
        <UiLoader v-if="step.status === 'running'" class="loader" />
        <UiInfo :accent="STEP_ACCENTS[step.status]">
          {{ step.label }}
        </UiInfo>
      </li>
    </ul>
    <UiInfo v-if="host.lastError !== null && !hideError" accent="danger" wrap>
      {{ getErrorSummary(host.lastError) }}
    </UiInfo>
  </div>
</template>

<script lang="ts" setup>
import { type FrontXoHost, useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { usePoolRollingUpdateLabels } from '@/modules/pool/composables/use-pool-rolling-update-labels.composable.ts'
import {
  getRollingUpdateHostStatus,
  getRollingUpdateStepColumns,
  type RollingUpdateStepColumn,
} from '@/modules/pool/utils/rolling-update.util.ts'
import VtsObjectIcon from '@core/components/object-icon/VtsObjectIcon.vue'
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { useMapper } from '@core/packages/mapper'
import type { PoolRollingUpdateRecoveryHost, PoolRollingUpdateRecoveryStep } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

type RollingUpdateStepLabelId = RollingUpdateStepColumn['id'] | NonNullable<RollingUpdateStepColumn['runningStep']>

const { host } = defineProps<{
  hostId: FrontXoHost['id']
  host: PoolRollingUpdateRecoveryHost
  // The record keeps the error of the previous attempt while the run is resumed
  hideError?: boolean
}>()

const STEP_ACCENTS: Record<PoolRollingUpdateRecoveryStep['status'], InfoAccent> = {
  pending: 'muted',
  running: 'info',
  'observed-succeeded': 'success',
  failed: 'danger',
  'not-needed': 'muted',
}

const { t } = useI18n()

const { getHostById } = useXoHostCollection()

const { getErrorSummary } = usePoolRollingUpdateLabels()

const status = useMapper<PoolRollingUpdateRecoveryHost['status'] | 'unknown', { label: string; accent: TagAccent }>(
  () => getRollingUpdateHostStatus(host),
  () => ({
    pending: { label: t('rolling-update:host-status:pending'), accent: 'muted' },
    running: { label: t('rolling-update:host-status:running'), accent: 'info' },
    interrupted: { label: t('rolling-update:host-status:interrupted'), accent: 'warning' },
    succeeded: { label: t('rolling-update:host-status:succeeded'), accent: 'success' },
    failed: { label: t('rolling-update:host-status:failed'), accent: 'danger' },
    'not-needed': { label: t('rolling-update:host-status:not-needed'), accent: 'neutral' },
    unknown: { label: t('unknown'), accent: 'neutral' },
  }),
  'unknown'
)

const stepLabels = computed(
  (): Record<RollingUpdateStepLabelId, string> => ({
    xostor: t('rolling-update:step:xostor'),
    linstor: t('rolling-update:step:linstor'),
    linstorHealth: t('rolling-update:step:linstor-health'),
    evacuate: t('rolling-update:step:evacuate'),
    update: t('rolling-update:step:update'),
    reboot: t('rolling-update:step:reboot'),
    enable: t('rolling-update:step:enable'),
    restoreVms: t('rolling-update:step:restore-vms'),
  })
)

const steps = computed(() =>
  getRollingUpdateStepColumns(host).map(step => ({ ...step, label: stepLabels.value[step.runningStep ?? step.id] }))
)
</script>

<style lang="postcss" scoped>
.pool-updates-host {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;

  .host,
  .steps,
  .step {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }

  .steps {
    flex-wrap: wrap;
    gap: 2.4rem;
  }

  .loader {
    width: 1.6rem;
    height: 1.6rem;
  }
}
</style>
