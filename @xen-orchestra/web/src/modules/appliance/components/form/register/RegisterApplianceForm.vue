<template>
  <div class="register-appliance-form">
    <UiTitle>{{ t('appliance:xen-orchestra-account') }}</UiTitle>
    <div class="account">
      <div class="credentials">
        <FormTextInput v-bind="emailInputBindings" />
        <FormPasswordInput v-bind="passwordInputBindings" />
      </div>
      <UiLink :href="XO_LINKS.VATES_ACCOUNT" size="small">
        {{ t('appliance:create-account') }}
      </UiLink>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { useRegisterApplianceForm } from '@/modules/appliance/form/register/use-register-appliance-form.ts'
import FormPasswordInput from '@/shared/components/form/FormPasswordInput.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import { XO_LINKS } from '@/shared/constants.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { emailInputBindings, passwordInputBindings, validateAndBuildPayload } = useRegisterApplianceForm()

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.register-appliance-form {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .account {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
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
