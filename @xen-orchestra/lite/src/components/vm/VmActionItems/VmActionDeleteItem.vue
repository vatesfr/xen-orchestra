<template>
  <MenuItem accent="danger" :busy="isDeletingVms" icon="fa:trash" @click="deleteVms()">
    {{ t('action:delete') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmDelete } from '@/modules/vm/composables/vm-delete.composable.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vmRefs } = defineProps<{
  vmRefs: XenApiVm['$ref'][]
}>()

const { t } = useI18n()

const { getByOpaqueRefs } = useVmStore().subscribe()

const { deleteVms, isDeletingVms } = useVmDelete(() => getByOpaqueRefs(vmRefs))
</script>
