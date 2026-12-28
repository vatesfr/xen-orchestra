<template>
  <UiModal accent="warning" icon="status:warning-picto" @confirm="onConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('modal:otp-disable-title') }}
    </template>

    <template #content>
      <div class="otp-disable-modal">
        <UiAlert v-if="wrongCode" accent="danger">{{ t('invalid-code') }}</UiAlert>
        <FormTextInput v-bind="codeInputBindings" />
      </div>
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
import { useDisableOtpForm } from '@/modules/account/form/use-disable-otp-form.ts'
import type { DisableXoUserOtpPayload } from '@/modules/account/jobs/xo-user-otp-disable.job.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  wrongCode: boolean
}>()

const emit = defineEmits<{
  confirm: [payload: DisableXoUserOtpPayload]
  cancel: []
}>()

const { t } = useI18n()

const { codeInputBindings, validateAndBuildPayload } = useDisableOtpForm()

async function onConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.otp-disable-modal {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
