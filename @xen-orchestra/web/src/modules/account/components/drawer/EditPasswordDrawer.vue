<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:edit-password') }}</template>

    <template #content>
      <div class="edit-password-drawer">
        <UiTitle>{{ t('general-information') }}</UiTitle>
        <VtsRequiredHint />
        <div class="fields">
          <FormPasswordInput
            v-bind="oldPasswordInputBindings"
            :error="oldPasswordInputBindings.error ?? oldPasswordServerError"
            class="full-row"
          />
          <div class="new-password">
            <FormPasswordInput v-bind="newPasswordInputBindings" />
            <UiInfo accent="info" wrap>{{ t('password-strength-info') }}</UiInfo>
          </div>
          <FormPasswordInput v-bind="confirmPasswordInputBindings" />
        </div>
      </div>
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
import { useServerFieldError } from '@/modules/account/composables/use-server-field-error.composable.ts'
import { useEditPasswordForm } from '@/modules/account/form/use-edit-password-form.ts'
import type { ChangeXoUserPasswordPayload } from '@/modules/account/jobs/xo-user-password-change.job.ts'
import FormPasswordInput from '@/shared/components/form/FormPasswordInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { errorMessage } = defineProps<{
  errorMessage?: string
}>()

const emit = defineEmits<{
  cancel: []
  confirm: [payload: ChangeXoUserPasswordPayload]
}>()

const { t } = useI18n()

const { oldPasswordInputBindings, newPasswordInputBindings, confirmPasswordInputBindings, validateAndBuildPayload } =
  useEditPasswordForm()

const oldPasswordServerError = useServerFieldError(
  () => oldPasswordInputBindings.value.modelValue,
  () => errorMessage
)

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.edit-password-drawer {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .fields {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;

    @media (--medium-or-large) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;

      .full-row {
        grid-column: 1 / -1;
        max-width: calc(50% - 1.2rem);
      }
    }
  }

  .new-password {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
