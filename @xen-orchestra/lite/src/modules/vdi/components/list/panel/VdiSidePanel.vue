<template>
  <VtsSidePanel :has-selection="!!vdi" @close="emit('close')">
    <template v-if="vdi && vm" #actions>
      <VbdConnectionToggleButton v-if="vbd" :vbd :vm />
      <VdiMigrateButton :vdi :vm />
    </template>
    <template v-if="vdi && vm" #more-actions>
      <VdiImportExportMenu :vdi />
      <VbdDetachButton v-if="vbd" :vbd />
      <VdiDeleteButton :vdi :vm />
    </template>
    <template v-if="vdi" #default>
      <VdiInfosCard :vdi :vbd />
      <VdiSpaceCard :vdi />
      <VdiConfigurationCard :vdi :vbd />
    </template>
  </VtsSidePanel>
</template>

<script setup lang="ts">
import type { XenApiVbd, XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import VbdConnectionToggleButton from '@/modules/vbd/components/actions/connection/VbdConnectionToggleButton.vue'
import VbdDetachButton from '@/modules/vbd/components/actions/detach/VbdDetachButton.vue'
import VdiDeleteButton from '@/modules/vdi/components/actions/delete/VdiDeleteButton.vue'
import VdiImportExportMenu from '@/modules/vdi/components/actions/import-export/VdiImportExportMenu.vue'
import VdiMigrateButton from '@/modules/vdi/components/actions/migrate/VdiMigrateButton.vue'
import VdiConfigurationCard from '@/modules/vdi/components/list/panel/cards/VdiConfigurationCard.vue'
import VdiInfosCard from '@/modules/vdi/components/list/panel/cards/VdiInfosCard.vue'
import VdiSpaceCard from '@/modules/vdi/components/list/panel/cards/VdiSpaceCard.vue'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
defineProps<{
  vdi?: XenApiVdi
  vbd?: XenApiVbd
  vm?: XenApiVm
}>()
const emit = defineEmits<{
  close: []
}>()
</script>
