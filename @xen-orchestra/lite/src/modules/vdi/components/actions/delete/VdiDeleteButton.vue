<template>
  <VtsDeleteButton
    :hint="deleteVdisErrorMessage"
    :disabled="!canDeleteVdis"
    :busy="isDeletingVdis"
    @click="deleteVdis()"
  />
</template>

<script lang="ts" setup>
import type { XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { useVdiDelete } from '@/modules/vdi/composables/use-vdi-delete.composable.ts'
import VtsDeleteButton from '@core/components/delete-button/VtsDeleteButton.vue'

const { vdi } = defineProps<{
  vdi: XenApiVdi
}>()

const { deleteVdis, canDeleteVdis, isDeletingVdis, deleteVdisErrorMessage } = useVdiDelete(() => [vdi])
</script>
