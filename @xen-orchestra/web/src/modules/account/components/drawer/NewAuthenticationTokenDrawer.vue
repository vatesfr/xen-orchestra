<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('action:new-authentication-token') }}
    </template>

    <template #content>
      <div class="form">
        <FormTextInput v-bind="descriptionInputBindings" />
        <AuthenticationTokenFormDateInput v-bind="expirationDateInputBindings" />
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>
        {{ t('action:create') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script setup lang="ts">
import AuthenticationTokenFormDateInput from '@/modules/account/components/form/inputs/AuthenticationTokenFormDateInput.vue'
import { useNewAuthenticationTokenForm } from '@/modules/account/form/use-new-authentication-token-form.ts'
import type { NewAuthenticationTokenPayload } from '@/modules/account/jobs/xo-authentication-token-create.job.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useI18n } from 'vue-i18n'

const emit = defineEmits<{
  cancel: []
  confirm: [payload: NewAuthenticationTokenPayload]
}>()

const { t } = useI18n()

const { descriptionInputBindings, expirationDateInputBindings, validateAndBuildPayload } =
  useNewAuthenticationTokenForm()

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
