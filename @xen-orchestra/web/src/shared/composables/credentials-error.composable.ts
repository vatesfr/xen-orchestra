import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { computed, type ComputedRef, ref, watch, type WatchSource } from 'vue'
import { useI18n } from 'vue-i18n'

export function useCredentialsError(credentialSources: WatchSource[]) {
  const { t } = useI18n()

  const credentialsError = ref<InputWrapperMessage>()

  watch(credentialSources, () => {
    credentialsError.value = undefined
  })

  function showCredentialsError() {
    credentialsError.value = toDangerMessage(t('invalid-username-or-password'))
  }

  function withCredentialsError<TField extends { error: InputWrapperMessage | undefined }>(
    field: ComputedRef<TField>
  ): ComputedRef<TField> {
    return computed(() => ({ ...field.value, error: field.value.error ?? credentialsError.value }))
  }

  return { showCredentialsError, withCredentialsError }
}
