<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('attach-vdi') }}</template>

    <template #content>
      <div class="content">
        <VdiFormSelect v-bind="srSelectBindings" :warning="srWarning" />
        <VdiFormSelect v-bind="vdiSelectBindings" :warning="vdiWarning" />
        <VbdOptionsCheckboxes
          v-model:read-only="readOnly"
          v-model:bootable="bootable"
          :is-pv
          :read-only-disabled-reason="forceReadOnly ? t('info:vdi-attached-rw') : undefined"
        />
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:attach-vdi') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { NewVbdPayload } from '@/modules/vbd/jobs/vbd-create.job.ts'
import VbdOptionsCheckboxes from '@/modules/vdi/components/drawer/VbdOptionsCheckboxes.vue'
import VdiFormSelect from '@/modules/vdi/components/form/VdiFormSelect.vue'
import { useVdiAttachForm } from '@/modules/vdi/form/attach/use-vdi-attach-form.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const emit = defineEmits<{
  confirm: [payload: NewVbdPayload]
  cancel: []
}>()

const { t } = useI18n()

const {
  srSelectBindings,
  srWarning,
  vdiSelectBindings,
  vdiWarning,
  readOnly,
  forceReadOnly,
  bootable,
  isPv,
  validateAndBuildPayload,
} = useVdiAttachForm(() => vm)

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
