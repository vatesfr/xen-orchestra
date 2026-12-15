<template>
  <MenuItem
    :busy="isEditingVm"
    :disabled="!canEditVm && !isEditingVm"
    :restricted="isEditVmRestricted"
    accent="neutral"
    icon="action:edit"
    @click="editVm()"
  >
    {{ t('action:edit') }}
  </MenuItem>
</template>

<script setup lang="ts">
import { useVmEdit } from '@/modules/vm/composables/use-vm-edit.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { editVm, canEditVm, isEditingVm, isEditVmRestricted } = useVmEdit(() => vm)
</script>
