import type { XenApiSr } from '@/libs/xen-api/xen-api.types.ts'
import { useSrStore } from '@/stores/xen-api/sr.store.ts'
import {
  type FormValidationConfig,
  mergeValidationConfigs,
  required,
  withMessage,
} from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export type BaseVdiFormData = {
  sr: XenApiSr['$ref'] | undefined
}

export function useVdiFormBase<T extends BaseVdiFormData & Record<string, unknown>>(
  formData: T,
  options: {
    excludedSrRef?: MaybeRefOrGetter<XenApiSr['$ref'] | undefined>
    extraConfig?: FormValidationConfig<T>
  } = {}
) {
  const { t } = useI18n()

  const { records: srs, getByOpaqueRef: getSr } = useSrStore().subscribe()

  const baseConfig: FormValidationConfig<BaseVdiFormData> = {
    errors: {
      onSubmit: () => ({ sr: { required: withMessage(required, () => t('sr-required')) } }),
    },
  }

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(
    formData,
    mergeValidationConfigs(baseConfig, options.extraConfig)
  )

  const writableSrs = computed(() =>
    srs.value.filter(
      sr => sr.content_type !== 'iso' && sr.physical_size > 0 && sr.$ref !== toValue(options.excludedSrRef)
    )
  )

  const { id: srSelectId } = useFormSelect('sr', writableSrs, {
    searchable: true,
    required: true,
    option: { id: '$ref', label: 'name_label', value: '$ref' },
  })

  const selectedSr = computed(() => (formData.sr !== undefined ? getSr(formData.sr) : undefined))

  return {
    useField,
    useFormSelect,
    useSelect,
    validate,
    selectedSr,
    srSelectBindings: useSelect(srSelectId, () => ({ label: t('storage-repository') })),
  }
}
