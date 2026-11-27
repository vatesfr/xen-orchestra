<template>
  <div class="install-update-form">
    <UiTitle>{{ t('appliance:before-installing') }}</UiTitle>
    <FormRichCheckbox
      v-bind="snapshotCheckboxBindings"
      :description="t('appliance:snapshot-before-install-description')"
      :tag="t('recommended')"
    >
      {{ t('appliance:snapshot-before-install') }}
    </FormRichCheckbox>
  </div>
</template>

<script lang="ts" setup>
import { useInstallUpdateForm } from '@/modules/appliance/form/install-update/use-install-update-form.ts'
import FormRichCheckbox from '@/shared/components/form/FormRichCheckbox.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { snapshotErrorMessage } = defineProps<{
  snapshotErrorMessage?: string
}>()

const { t } = useI18n()

const { snapshotCheckboxBindings, buildPayload } = useInstallUpdateForm(() => snapshotErrorMessage)

defineExpose({
  validate: buildPayload,
})
</script>

<style lang="postcss" scoped>
.install-update-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
