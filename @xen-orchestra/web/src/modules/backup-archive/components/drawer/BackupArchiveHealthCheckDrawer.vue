<template>
  <UiDrawer class="backup-archive-health-check-drawer" @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('action:run-health-check') }}
    </template>

    <template #content>
      <VtsInputWrapper :label="srSelectBindings.label" :message="srSelectBindings.error" wrap-message>
        <VtsSelect :id="srSelectBindings.id" accent="neutral">
          <template #default="{ option }">
            <VtsOption :option>
              <span class="select-option">
                <VtsIcon v-if="option.properties.icon" :name="option.properties.icon" size="medium" />
                {{ option.properties.label }}
              </span>
            </VtsOption>
          </template>
        </VtsSelect>
      </VtsInputWrapper>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />

      <VtsOverlayConfirmButton>
        {{ t('action:run-health-check') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import { useBackupArchiveHealthCheckForm } from '@/modules/backup-archive/form/health-check/use-backup-archive-health-check-form.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useI18n } from 'vue-i18n'

const emit = defineEmits<{
  confirm: [srId: FrontXoSr['id']]
  cancel: []
}>()

const { t } = useI18n()

const { srSelectBindings, validateAndGetSrId } = useBackupArchiveHealthCheckForm()

async function handleConfirm() {
  const srId = await validateAndGetSrId()

  if (srId === undefined) {
    return
  }

  emit('confirm', srId)
}
</script>

<style lang="postcss" scoped>
.backup-archive-health-check-drawer {
  .select-option {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
  }
}
</style>
