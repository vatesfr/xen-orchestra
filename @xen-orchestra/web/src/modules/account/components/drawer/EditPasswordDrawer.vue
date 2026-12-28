<template>
  <UiDrawer @confirm="onConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:edit-password') }}</template>

    <template #content>
      <UiAlert v-if="errorMessage !== undefined" accent="danger" class="error">
        {{ errorMessage }}
      </UiAlert>

      <div class="edit-password-drawer">
        <UiTitle>{{ t('general-information') }}</UiTitle>
        <div class="fields">
          <FormPasswordInput v-bind="oldPasswordInputBindings" class="full-row" />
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
import { useChangePasswordForm } from '@/modules/account/form/use-change-password-form.ts'
import type { ChangeXoUserPasswordPayload } from '@/modules/account/jobs/xo-user-password-change.job.ts'
import FormPasswordInput from '@/shared/components/form/FormPasswordInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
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
  useChangePasswordForm()

async function onConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.error {
  margin-block-end: 2.4rem;
}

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
