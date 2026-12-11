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
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VifFormFields from '@/modules/vif/components/form/VifFormFields.vue'
import { useNewVifForm } from '@/modules/vif/form/new/use-new-vif-form.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

const { vmId, poolId } = defineProps<{
  vmId: FrontXoVm['id']
  poolId: FrontXoPool['id']
}>()

const {
  networkSelectBindings,
  macInputBindings,
  rateLimitInputBindings,
  allowedIpsTextareaBindings,
  txChecksummingCheckboxBindings,
  validateAndBuildPayload,
} = useNewVifForm(
  () => vmId,
  () => poolId
)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>
