<template>
  <VifFormFields
    :network-select-bindings
    :mac-input-bindings
    :rate-limit-input-bindings
    :allowed-ips-textarea-bindings
    :tx-checksumming-checkbox-bindings
  />
</template>

<script setup lang="ts">
import VifFormFields from '@/modules/vif/components/form/VifFormFields.vue'
import { useEditVifForm } from '@/modules/vif/form/edit/use-edit-vif-form.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'

const { vif } = defineProps<{
  vif: FrontXoVif
}>()

const {
  networkSelectBindings,
  macInputBindings,
  rateLimitInputBindings,
  allowedIpsTextareaBindings,
  txChecksummingCheckboxBindings,
  validateAndBuildPayload,
} = useEditVifForm(vif)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>
