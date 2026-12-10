<template>
  <div class="edit-proxy-form">
    <UiTitle>{{ t('configuration') }}</UiTitle>
    <div class="row address">
      <FormTextInput v-bind="hostInputBindings" />
      <FormTextInput v-bind="portInputBindings" />
    </div>
    <div class="row">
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
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: XoaProxy
}>()

const { t } = useI18n()

const { hostInputBindings, portInputBindings, usernameInputBindings, passwordInputBindings, validateAndBuildPayload } =
  useProxyForm(proxy)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.edit-proxy-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .row {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;

    & > * {
      min-width: 0;
    }

    @media (--medium-or-large) {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
  }

  .address {
    @media (--medium-or-large) {
      grid-template-columns: 3fr 1fr;
    }
  }
}
</style>
