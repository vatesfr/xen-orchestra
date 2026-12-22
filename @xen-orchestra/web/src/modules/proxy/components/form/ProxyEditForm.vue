<template>
  <div class="proxy-edit-form">
    <VtsRequiredHint />
    <div class="section">
      <UiTitle>{{ t('proxy') }}</UiTitle>
      <FormTextInput v-bind="nameInputBindings" />
      <FormSelect v-bind="vmSelectBindings" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useXoProxyEditForm } from '@/modules/proxy/form/use-xo-proxy-edit-form.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { t } = useI18n()

const { validateAndBuildPayload, nameInputBindings, vmSelectBindings } = useXoProxyEditForm(proxy)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.proxy-edit-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
  text-align: start;

  .section {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
  }
}
</style>
