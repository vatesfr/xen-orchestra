<template>
  <VtsActionButton
    :busy="isEditingProxy"
    accent="brand"
    icon="action:edit"
    variant="tertiary"
    @click="openEditProxyDrawer()"
  >
    {{ t('action:edit-xoa-proxy') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useEditProxy } from '@/modules/appliance/composables/use-edit-proxy.composable.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: XoaProxy
}>()

const { t } = useI18n()

const { openEditProxyDrawer, isEditingProxy } = useEditProxy(() => proxy)
</script>
