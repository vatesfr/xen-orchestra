<template>
  <UiDrawer class="export-support-bundle-drawer" @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:export-support-bundle') }}</template>

    <template #content>
      <div class="alerts">
        <UiAlert v-if="errorMessage !== undefined" accent="danger">
          <span class="typo-body-bold">{{ t('appliance:support-bundle-export-failed') }}</span>
          <template #description>{{ errorMessage }}</template>
        </UiAlert>
        <UiAlert accent="info">
          <span class="typo-body-bold">{{ t('appliance:support-bundle-encrypted') }}</span>
          <template #description>{{ t('appliance:support-bundle-encrypted-description') }}</template>
        </UiAlert>
      </div>
      <VtsRequiredHint class="required-hint" />
      <SupportBundleForm ref="form" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:export') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import SupportBundleForm from '@/modules/appliance/components/form/support-bundle/SupportBundleForm.vue'
import type { SupportBundlePayload } from '@/modules/appliance/types/support-bundle.type.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  errorMessage?: string
}>()

const emit = defineEmits<{
  confirm: [payload: SupportBundlePayload]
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
.export-support-bundle-drawer {
  .alerts {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
  }

  .required-hint {
    margin-block: 2.4rem;
  }
}
</style>
