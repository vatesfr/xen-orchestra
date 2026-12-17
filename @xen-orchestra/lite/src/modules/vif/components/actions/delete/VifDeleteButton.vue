<template>
  <VtsDeleteButton
    :hint="deleteVifsErrorMessage"
    :disabled="!canDeleteVifs"
    :busy="isDeletingVifs"
    @click="deleteVifs()"
  />
</template>

<script lang="ts" setup>
import type { XenApiVif } from '@/libs/xen-api/xen-api.types.ts'
import { useVifDelete } from '@/modules/vif/composables/use-vif-delete.composable.ts'
import VtsDeleteButton from '@core/components/delete-button/VtsDeleteButton.vue'

const { vif } = defineProps<{
  vif: XenApiVif
}>()

const { deleteVifs, canDeleteVifs, isDeletingVifs, deleteVifsErrorMessage } = useVifDelete(() => [vif])
</script>
