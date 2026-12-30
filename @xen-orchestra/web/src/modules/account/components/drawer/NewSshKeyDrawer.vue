<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:new-ssh-key') }}</template>

    <template #content>
      <div class="form">
        <VtsRequiredHint />
        <FormTextInput v-bind="titleInputBindings" />
        <FormTextarea v-bind="keyInputBindings" />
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
import { useNewSshKeyForm } from '@/modules/account/form/use-new-ssh-key-form.ts'
import type { SshKey } from '@/modules/account/types/ssh-key.type.ts'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useI18n } from 'vue-i18n'

const { existingSshKeys } = defineProps<{
  existingSshKeys: SshKey[]
}>()

const emit = defineEmits<{
  cancel: []
  confirm: [payload: SshKey]
}>()

const { t } = useI18n()

const { titleInputBindings, keyInputBindings, validateAndBuildPayload } = useNewSshKeyForm(() => existingSshKeys)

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
