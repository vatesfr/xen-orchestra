<template>
  <UiDrawer class="set-proxy-drawer" @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:set-proxy') }}</template>

    <template #content>
      <UiAlert accent="info">
        <span class="typo-body-bold">{{ t('appliance:proxy-only-without-internet') }}</span>
        <template #description>{{ t('appliance:proxy-only-without-internet-description') }}</template>
      </UiAlert>
      <VtsRequiredHint class="required-hint" />
      <SetProxyForm ref="form" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:set-proxy') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import SetProxyForm from '@/modules/appliance/components/form/set-proxy/SetProxyForm.vue'
import type { XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

const emit = defineEmits<{
  confirm: [payload: XoaProxyPayload]
  cancel: []
}>()

const { t } = useI18n()

const form = useTemplateRef('form')

async function handleConfirm() {
  const payload = await form.value?.validate()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.set-proxy-drawer {
  .required-hint {
    margin-block: 2.4rem;
  }
}
</style>
