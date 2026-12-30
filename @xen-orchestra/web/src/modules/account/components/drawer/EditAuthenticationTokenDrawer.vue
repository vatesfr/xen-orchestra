<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('action:edit-authentication-token') }}
    </template>

    <template #content>
      <FormTextInput v-bind="descriptionInputBindings" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>
        {{ t('action:save') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script setup lang="ts">
import { useEditAuthenticationTokenForm } from '@/modules/account/form/use-edit-authentication-token-form.ts'
import type { EditAuthenticationTokenPayload } from '@/modules/account/jobs/xo-authentication-token-edit.job.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import type { XoAuthenticationToken } from '@vates/types'
import { useI18n } from 'vue-i18n'

const { token } = defineProps<{
  token: XoAuthenticationToken
}>()

const emit = defineEmits<{
  cancel: []
  confirm: [payload: EditAuthenticationTokenPayload]
}>()

const { t } = useI18n()

const { descriptionInputBindings, buildPayload } = useEditAuthenticationTokenForm(token)

function handleConfirm() {
  emit('confirm', buildPayload())
}
</script>
