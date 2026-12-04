<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:migrate-vdi-on-sr') }}</template>

    <template #content>
      <NetworkFormSelect v-bind="srSelectBindings" :label="t('destination-sr')" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:migrate-vdi-on-sr') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import type { XenApiSr, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import NetworkFormSelect from '@/modules/network/components/form/new/inputs/NetworkFormSelect.vue'
import { type BaseVdiFormData, useVdiFormBase } from '@/modules/vdi/form/use-vdi-form-base.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

const { vdi } = defineProps<{
  vdi: XenApiVdi
}>()

const emit = defineEmits<{
  confirm: [sr: XenApiSr]
  cancel: []
}>()

const { t } = useI18n()

const { validate, selectedSr, srSelectBindings } = useVdiFormBase(reactive<BaseVdiFormData>({ sr: undefined }), {
  excludedSrRef: () => vdi.SR,
})

async function handleConfirm() {
  if ((await validate()) && selectedSr.value !== undefined) {
    emit('confirm', selectedSr.value)
  }
}
</script>
