<template>
  <VtsActionButton
    :busy="isDeletingProxy"
    accent="danger"
    icon="action:delete"
    variant="tertiary"
    @click="openDeleteProxyModal()"
  >
    {{ t('action:delete-proxy') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useDeleteProxy } from '@/modules/appliance/composables/use-delete-proxy.composable.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: XoaProxy
}>()

const { t } = useI18n()

const { openDeleteProxyModal, isDeletingProxy } = useDeleteProxy(() => proxy)
</script>
