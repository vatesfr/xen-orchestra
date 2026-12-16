<template>
  <div class="proxy-form">
    <UiTitle>{{ t('configuration') }}</UiTitle>
    <div class="address">
      <FormTextInput v-bind="hostInputBindings" />
      <VtsNumberInput v-bind="portInputBindings" />
    </div>
    <div class="credentials">
      <FormTextInput v-bind="usernameInputBindings" />
      <FormPasswordInput v-bind="passwordInputBindings" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { useProxyForm } from '@/modules/appliance/form/proxy/use-proxy-form.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import FormPasswordInput from '@/shared/components/form/FormPasswordInput.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsNumberInput from '@core/components/number-input/VtsNumberInput.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy?: XoaProxy
}>()

const { t } = useI18n()

const { hostInputBindings, portInputBindings, usernameInputBindings, passwordInputBindings, validateAndBuildPayload } =
  useProxyForm(proxy)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.proxy-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .address {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 1fr);
    gap: 2.4rem;

    @media (--small) {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .credentials {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 2.4rem;

    @media (--small) {
      grid-template-columns: minmax(0, 1fr);
    }
  }
}
</style>
