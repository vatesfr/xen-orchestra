<template>
  <VtsActionsMenu :label="t('more-actions')" no-section-title>
    <ApplianceEditProxyButton :proxy />
    <ApplianceDeleteProxyButton :proxy />
  </VtsActionsMenu>
</template>

<script lang="ts" setup>
import ApplianceDeleteProxyButton from '@/modules/appliance/components/actions/delete-proxy/ApplianceDeleteProxyButton.vue'
import ApplianceEditProxyButton from '@/modules/appliance/components/actions/edit-proxy/ApplianceEditProxyButton.vue'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  proxy: XoaProxy
}>()

const { t } = useI18n()
</script>
