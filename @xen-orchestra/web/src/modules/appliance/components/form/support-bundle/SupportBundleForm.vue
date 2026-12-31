<template>
  <div class="support-bundle-form">
    <UiTitle>{{ t('encryption') }}</UiTitle>
    <div class="passphrases">
      <FormPasswordInput v-bind="passphraseInputBindings" />
      <FormPasswordInput v-bind="passphraseConfirmationInputBindings" />
    </div>
    <UiTitle>{{ t('appliance:support-bundle-content') }}</UiTitle>
    <SupportBundleGroupsField v-bind="groupsBindings" />
    <FormSelect v-bind="poolsSelectBindings" />
    <FormSelect v-if="hasTasks" v-bind="tasksPeriodSelectBindings" />
    <div class="anonymize">
      <FormCheckbox v-bind="anonymizeCheckboxBindings" />
      <!-- not the info of the checkbox, which is cut after one line: this warning must be readable -->
      <UiInfo accent="info" wrap>{{ t('appliance:support-bundle-anonymize-info') }}</UiInfo>
    </div>
  </div>
</template>

<script lang="ts" setup>
import SupportBundleGroupsField from '@/modules/appliance/components/form/support-bundle/SupportBundleGroupsField.vue'
import { useSupportBundleForm } from '@/modules/appliance/form/support-bundle/use-support-bundle-form.ts'
import FormCheckbox from '@/shared/components/form/FormCheckbox.vue'
import FormPasswordInput from '@/shared/components/form/FormPasswordInput.vue'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const {
  passphraseInputBindings,
  passphraseConfirmationInputBindings,
  anonymizeCheckboxBindings,
  groupsBindings,
  poolsSelectBindings,
  tasksPeriodSelectBindings,
  hasTasks,
  validateAndBuildPayload,
} = useSupportBundleForm()

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.support-bundle-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .passphrases {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 2.4rem;

    @media (--small) {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .anonymize {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
}
</style>
