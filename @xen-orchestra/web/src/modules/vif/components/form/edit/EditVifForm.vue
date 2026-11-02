<template>
  <VtsForm class="edit-vif-form" @submit="onSubmit()">
    <VifFormFields
      class="fields"
      :network-select-bindings
      :mac-input-bindings
      :rate-limit-input-bindings
      :allowed-ips-textarea-bindings
      :tx-checksumming-checkbox-bindings
    />
    <div class="buttons">
      <UiLink :to="cancelTo" size="medium">
        {{ t('cancel') }}
      </UiLink>
      <UiButton type="submit" size="medium" accent="brand" variant="primary">
        {{ t('action:save') }}
      </UiButton>
    </div>
  </VtsForm>
</template>

<script setup lang="ts">
import VifFormFields from '@/modules/vif/components/form/VifFormFields.vue'
import { useEditVifForm } from '@/modules/vif/form/edit/use-edit-vif-form.ts'
import type { EditVifPayload } from '@/modules/vif/jobs/xo-vif-edit.job.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import VtsForm from '@core/components/form/VtsForm.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

const { vif } = defineProps<{
  vif: FrontXoVif
  cancelTo: RouteLocationRaw
}>()

const emit = defineEmits<{
  save: [data: EditVifPayload]
}>()

const { t } = useI18n()

const {
  networkSelectBindings,
  macInputBindings,
  rateLimitInputBindings,
  allowedIpsTextareaBindings,
  txChecksummingCheckboxBindings,
  validateAndBuildPayload,
} = useEditVifForm(vif)

async function onSubmit() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('save', payload)
  }
}
</script>

<style lang="postcss" scoped>
.edit-vif-form {
  .fields {
    max-width: 88rem;

    @media (--medium-or-large) {
      :deep(.row) {
        gap: 8rem;
      }
    }
  }

  .buttons {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 2.4rem;
    margin-block-start: 2.4rem;
  }
}
</style>
