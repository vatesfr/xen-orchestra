<template>
  <MenuItem :busy="isCreatingVdi" accent="neutral" icon="fa:plus" @click="openNewVdiDrawer()">
    {{ t('action:create-vdi') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useNewVdi } from '@/modules/vdi/composables/use-new-vdi.composable.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const { openNewVdiDrawer, isCreatingVdi } = useNewVdi(() => vm)
</script>
