<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('create-new-vdi') }}</template>

    <template #content>
      <div class="content">
        <NetworkFormTextInput v-bind="nameInputBindings" />
        <UiTextarea v-model.trim="description" accent="neutral">{{ t('vdi-description') }}</UiTextarea>
        <VdiFormSelect v-bind="srSelectBindings" :warning="srWarning" />
        <VtsNumberInput v-bind="sizeInputBindings" />
        <VbdOptionsCheckboxes v-model:read-only="readOnly" v-model:bootable="bootable" :is-pv />
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:create') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import NetworkFormTextInput from '@/modules/network/components/form/new/inputs/NetworkFormTextInput.vue'
import VbdOptionsCheckboxes from '@/modules/vdi/components/drawer/VbdOptionsCheckboxes.vue'
import VdiFormSelect from '@/modules/vdi/components/form/VdiFormSelect.vue'
import { useNewVdiForm } from '@/modules/vdi/form/new/use-new-vdi-form.ts'
import type { NewVdiPayload } from '@/modules/vdi/jobs/vdi-create.job.ts'
import VtsNumberInput from '@core/components/number-input/VtsNumberInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const emit = defineEmits<{
  confirm: [payload: NewVdiPayload]
  cancel: []
}>()

const { t } = useI18n()

const {
  nameInputBindings,
  srSelectBindings,
  srWarning,
  sizeInputBindings,
  description,
  readOnly,
  bootable,
  isPv,
  validateAndBuildPayload,
} = useNewVdiForm(() => vm)

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
