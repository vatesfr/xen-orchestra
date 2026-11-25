<template>
  <div class="proxy-edit-form">
    <VtsRequiredHint />
    <FormTextInput v-bind="nameInputBindings" />
    <FormTextInput v-bind="addressInputBindings" />
    <FormSelect v-bind="vmSelectBindings" />
  </div>
</template>

<script setup lang="ts">
import { useXoProxyEditForm } from '@/modules/proxy/form/use-xo-proxy-edit-form.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { validate, payload, nameInputBindings, addressInputBindings, vmSelectBindings } = useXoProxyEditForm(proxy)

async function validateAndBuildPayload() {
  if (!(await validate())) {
    return undefined
  }

  return payload.value
}

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.proxy-edit-form {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
  max-width: 40rem;
}
</style>
