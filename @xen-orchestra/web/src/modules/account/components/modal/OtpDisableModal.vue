<template>
  <UiModal accent="warning" icon="status:warning-picto" @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('modal:otp-disable-title') }}
    </template>

    <template #content>
      <FormTextInput v-bind="codeInputBindings" :error="codeInputBindings.error ?? codeServerError" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>
        {{ t('action:disable') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import { useServerFieldError } from '@/modules/account/composables/use-server-field-error.composable.ts'
import { useDisableOtpForm } from '@/modules/account/form/use-disable-otp-form.ts'
import type { DisableXoUserOtpPayload } from '@/modules/account/jobs/xo-user-otp-disable.job.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { useI18n } from 'vue-i18n'

const { wrongCode } = defineProps<{
  wrongCode: boolean
}>()

const emit = defineEmits<{
  confirm: [payload: DisableXoUserOtpPayload]
  cancel: []
}>()

const { t } = useI18n()

const { codeInputBindings, validateAndBuildPayload } = useDisableOtpForm()

const codeServerError = useServerFieldError(
  () => codeInputBindings.value.modelValue,
  () => (wrongCode ? t('invalid-code') : undefined)
)

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>
