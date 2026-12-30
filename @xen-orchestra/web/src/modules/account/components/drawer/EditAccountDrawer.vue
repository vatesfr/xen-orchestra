<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:edit-account') }}</template>

    <template #content>
      <UiAlert v-if="alreadyExists" accent="danger" class="error">
        {{ t('account-edit-already-exists') }}
      </UiAlert>

      <div class="edit-account-drawer">
        <UiTitle>{{ t('general-information') }}</UiTitle>
        <VtsRequiredHint />
        <div class="fields">
          <FormTextInput v-bind="usernameInputBindings" class="full-row" />
          <FormTextInput v-bind="firstnameInputBindings" />
          <FormTextInput v-bind="lastnameInputBindings" />
          <FormTextInput v-bind="emailInputBindings" class="full-row" />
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
import { useEditAccountForm } from '@/modules/account/form/use-edit-account-form.ts'
import type { EditXoUserPayload } from '@/modules/user/jobs/xo-user-edit.job.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import type { XoUser } from '@vates/types'
import { useI18n } from 'vue-i18n'

const { user } = defineProps<{
  user: XoUser
  alreadyExists: boolean
}>()

const emit = defineEmits<{
  cancel: []
  confirm: [payload: EditXoUserPayload]
}>()

const { t } = useI18n()

const {
  usernameInputBindings,
  firstnameInputBindings,
  lastnameInputBindings,
  emailInputBindings,
  validateAndBuildPayload,
} = useEditAccountForm(user)

async function handleConfirm() {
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

.edit-account-drawer {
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
}
</style>
