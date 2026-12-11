import { useFormBindings } from '@core/packages/form-bindings'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, reactive } from 'vue'

export type InstallUpdatePayload = {
  snapshot: boolean
}

export function useInstallUpdateForm(rawSnapshotErrorMessage: MaybeRefOrGetter<string | undefined>) {
  const snapshotErrorMessage = toComputed(rawSnapshotErrorMessage)

  const formData = reactive<InstallUpdatePayload>({
    snapshot: false,
  })

  const { useField } = useFormBindings(formData)

  function buildPayload(): InstallUpdatePayload {
    return {
      snapshot: formData.snapshot,
    }
  }

  return {
    snapshotCheckboxBindings: useField('snapshot', () => ({
      disabled: snapshotErrorMessage.value !== undefined,
      disabledReason: snapshotErrorMessage.value,
    })),
    buildPayload,
  }
}
