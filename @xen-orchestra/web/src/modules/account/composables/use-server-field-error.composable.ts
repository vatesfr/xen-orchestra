import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { computed, type MaybeRefOrGetter, ref, toValue, watch } from 'vue'

export function useServerFieldError(
  value: MaybeRefOrGetter<string>,
  errorMessage: MaybeRefOrGetter<string | undefined>
) {
  const isEditedSinceError = ref(false)

  watch(
    () => toValue(errorMessage),
    () => {
      isEditedSinceError.value = false
    }
  )

  watch(
    () => toValue(value),
    () => {
      isEditedSinceError.value = true
    }
  )

  return computed(() => {
    const message = toValue(errorMessage)

    return message === undefined || isEditedSinceError.value ? undefined : toDangerMessage(message)
  })
}
