<template>
  <UiModal accent="info" @confirm="emit('confirm', options)" @dismiss="emit('cancel')">
    <template #title>
      {{ t('rolling-update:resume-title') }}
    </template>

    <template #content>
      <div class="content">
        <UiInfo accent="info" wrap>{{ t('rolling-update:resume-message') }}</UiInfo>
        <template v-if="operatorChanges.length > 0">
          <UiInfo v-for="change in operatorChanges" :key="getRollingUpdateItemKey(change)" accent="warning" wrap>
            {{ getOperatorChangeLabel(change) }}
          </UiInfo>
          <UiCheckbox v-model="options.acceptOperatorChanges" accent="brand">
            {{ t('rolling-update:accept-operator-changes') }}
          </UiCheckbox>
        </template>
        <UiCheckbox v-if="canBypassBackupCheck" v-model="options.bypassBackupCheck" accent="brand">
          {{ t('rolling-update:resume-bypass-backup-check') }}
        </UiCheckbox>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('cancel') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton :disabled="operatorChanges.length > 0 && !options.acceptOperatorChanges">
        {{ t('action:resume') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import { usePoolRollingUpdateLabels } from '@/modules/pool/composables/use-pool-rolling-update-labels.composable.ts'
import { getRollingUpdateItemKey, type RollingUpdateResumeOptions } from '@/modules/pool/utils/rolling-update.util.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import type { PoolRollingUpdateRecoveryOperatorChange } from '@vates/types'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

const { operatorChanges } = defineProps<{
  operatorChanges: PoolRollingUpdateRecoveryOperatorChange[]
  canBypassBackupCheck: boolean
}>()

const emit = defineEmits<{
  confirm: [options: RollingUpdateResumeOptions]
  cancel: []
}>()

const { t } = useI18n()

const { getOperatorChangeLabel } = usePoolRollingUpdateLabels()

const options = reactive<RollingUpdateResumeOptions>({})
</script>

<style lang="postcss" scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
