<template>
  <div class="edit-update-settings-form">
    <UiTitle>{{ t('configuration') }}</UiTitle>
    <ApplianceUpdateChannelRadio v-bind="channelChoiceRadioBindings" :channels />
    <FormTextInput v-if="isCustomChannel" v-bind="customChannelInputBindings" />
  </div>
</template>

<script lang="ts" setup>
import ApplianceUpdateChannelRadio from '@/modules/appliance/components/form/inputs/ApplianceUpdateChannelRadio.vue'
import { useEditUpdateSettingsForm } from '@/modules/appliance/form/edit-update-settings/use-edit-update-settings-form.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { channel, channels } = defineProps<{
  channel?: string
  channels: string[]
}>()

const { t } = useI18n()

const { isCustomChannel, channelChoiceRadioBindings, customChannelInputBindings, validateAndBuildPayload } =
  useEditUpdateSettingsForm(channel, channels)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.edit-update-settings-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
