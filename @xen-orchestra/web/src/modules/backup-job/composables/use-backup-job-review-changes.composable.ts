import { isEqual, mapValues } from 'lodash-es'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

export type BackupJobSelectionChanges = {
  addedIds: string[]
  deletedCount: number
}

export function useBackupJobReviewChanges<TFormData extends Record<string, unknown>>(
  rawFormData: MaybeRefOrGetter<TFormData>,
  rawSavedFormData: MaybeRefOrGetter<TFormData | undefined>
) {
  const overridden = computed(() => {
    const savedFormData = toValue(rawSavedFormData)

    return mapValues(
      toValue(rawFormData),
      (value, key) => savedFormData !== undefined && !isEqual(value, savedFormData[key as keyof TFormData])
    )
  })

  function getSelectionChanges(
    scopeTypeKey: keyof TFormData,
    idsKey: keyof TFormData
  ): BackupJobSelectionChanges | undefined {
    const formData = toValue(rawFormData)
    const savedFormData = toValue(rawSavedFormData)

    if (savedFormData === undefined || formData[scopeTypeKey] !== 'manual' || savedFormData[scopeTypeKey] !== 'manual') {
      return undefined
    }

    const ids = formData[idsKey] as string[]
    const savedIds = savedFormData[idsKey] as string[]

    return {
      addedIds: ids.filter(id => !savedIds.includes(id)),
      deletedCount: savedIds.filter(id => !ids.includes(id)).length,
    }
  }

  return {
    overridden,
    getSelectionChanges,
  }
}
