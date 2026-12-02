<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('attach-vdi') }}</template>

    <template #content>
      <div class="content">
        <NetworkFormSelect v-bind="srSelectBindings" />
        <NetworkFormSelect v-bind="vdiSelectBindings" />
        <VbdOptionsCheckboxes v-model:read-only="readOnly" v-model:bootable="bootable" :is-pv />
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
import NetworkFormSelect from '@/modules/network/components/form/new/inputs/NetworkFormSelect.vue'
import type { NewVbdPayload } from '@/modules/vbd/jobs/vbd-create.job.ts'
import VbdOptionsCheckboxes from '@/modules/vdi/components/drawer/VbdOptionsCheckboxes.vue'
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

const { srSelectBindings, vdiSelectBindings, readOnly, bootable, isPv, validateAndBuildPayload } = useVdiAttachForm(
  () => vm
)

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
