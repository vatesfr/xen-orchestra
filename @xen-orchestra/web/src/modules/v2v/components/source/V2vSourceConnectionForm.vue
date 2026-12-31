<template>
  <UiCard class="v2v-source-connection-form">
    <UiCardTitle>{{ title }}</UiCardTitle>
    <V2vPrerequisiteStatus :prerequisite :platform="form.platform" />
    <VtsForm class="form" @submit="emit('submit')">
      <div class="fields">
        <FormSelect v-bind="form.platformSelectBindings" class="platform" />
        <FormTextInput v-bind="form.hostInputBindings" class="host" />
        <FormTextInput v-bind="form.portInputBindings" />
        <FormTextInput v-bind="form.usernameInputBindings" class="credential" />
        <FormPasswordInput ref="passwordInput" v-bind="form.passwordInputBindings" class="credential" />
      </div>
      <div v-if="form.hasSslCheck" class="option">
        <FormCheckbox v-bind="form.skipSslCheckCheckboxBindings" />
        <span class="typo-body-regular-small hint">{{ t('skip-ssl-check-info') }}</span>
      </div>
      <UiInfo v-else accent="info" wrap>{{ t('v2v:hyperv:connection-info') }}</UiInfo>
      <FormCheckbox v-bind="form.rememberCheckboxBindings" />
      <UiInfo v-if="form.formData.remember" accent="warning" wrap>
        {{ t('remember-credentials-warning') }}
      </UiInfo>
      <UiAlert v-if="connectionError !== undefined" accent="danger">
        {{ t('error') }}
        <template #description>{{ connectionError }}</template>
      </UiAlert>
      <div class="actions">
        <UiButton accent="brand" variant="secondary" size="medium" @click="emit('cancel')">
          {{ t('cancel') }}
        </UiButton>
        <UiButton
          type="submit"
          accent="brand"
          variant="primary"
          size="medium"
          :busy="isConnecting"
          :disabled="!canConnect"
        >
          {{ t('action:connect') }}
        </UiButton>
      </div>
    </VtsForm>
  </UiCard>
</template>

<script lang="ts" setup>
import V2vPrerequisiteStatus from '@/modules/v2v/components/source/V2vPrerequisiteStatus.vue'
import type { V2vConnectionForm } from '@/modules/v2v/form/use-v2v-connection-form.ts'
import type { V2vPrerequisiteState } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import FormCheckbox from '@/shared/components/form/FormCheckbox.vue'
import FormPasswordInput from '@/shared/components/form/FormPasswordInput.vue'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsForm from '@core/components/form/VtsForm.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { V2V_PLATFORM } from '@vates/types'
import { computed, type Reactive, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

const { form } = defineProps<{
  form: Reactive<V2vConnectionForm>
  prerequisite: V2vPrerequisiteState
  canConnect: boolean
  isConnecting: boolean
  connectionError: string | undefined
}>()

const emit = defineEmits<{
  submit: []
  cancel: []
}>()

const { t } = useI18n()

const title = computed(() =>
  form.platform === V2V_PLATFORM.HYPERV ? t('v2v:connect-new-hyperv-source') : t('v2v:connect-new-vmware-source')
)

const passwordInput = useTemplateRef('passwordInput')

defineExpose({ focusPassword: () => passwordInput.value?.focus() })
</script>

<style lang="postcss" scoped>
.v2v-source-connection-form {
  .hint {
    color: var(--color-neutral-txt-secondary);
  }

  .form {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
  }

  .fields {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1.2rem;

    .platform {
      grid-column: span 4;
    }

    .host {
      grid-column: span 3;
    }

    .credential {
      grid-column: span 2;
    }
  }

  .option {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.8rem;
  }
}
</style>
