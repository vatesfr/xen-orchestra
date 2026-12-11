import type { BaseNewNetworkPayload } from '@/modules/network/jobs/network-create.job.ts'
import { usePoolStore } from '@/stores/xen-api/pool.store.ts'
import {
  type FormValidationConfig,
  integer,
  mergeValidationConfigs,
  minValue,
  outOfRange,
  required,
  withMessage,
} from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const MTU_MINIMUM = 68 // see RFC 791

const MTU_RANGE = { min: 1280, max: 9000 }

// 'nbd': NBD over TLS, 'insecure-nbd': NBD in clear, only on a network dedicated to backups
export type NetworkNbdMode = 'none' | 'nbd' | 'insecure-nbd'

export type BaseNetworkFormData = {
  name: string
  description: string
  mtu: number | undefined
  nbd: NetworkNbdMode
}

export function useNetworkFormBase<T extends BaseNetworkFormData>(
  formData: T,
  extraConfig?: FormValidationConfig<T>,
  { hasPifs = true }: { hasPifs?: boolean } = {}
) {
  const { t } = useI18n()

  const baseConfig: FormValidationConfig<BaseNetworkFormData> = {
    errors: {
      onSubmit: () => ({
        name: { required: withMessage(required, () => t('name-required')) },
      }),
      onBlur: () => ({
        mtu: {
          integer,
          minValue: withMessage(minValue(MTU_MINIMUM), () => t('form:error:minimum', { min: MTU_MINIMUM })),
        },
      }),
    },
    // Only for networks backed by physical interfaces, whose MTU they must support
    ...(hasPifs && {
      warnings: {
        onBlur: () => ({
          mtu: {
            outOfRange: withMessage(outOfRange(MTU_RANGE.min, MTU_RANGE.max), () =>
              t('network-create:warning:mtu-out-of-range', MTU_RANGE)
            ),
          },
        }),
      },
    }),
  }

  const { useField, useSelect, validate, hasWarnings } = useValidatedForm(
    formData,
    mergeValidationConfigs(baseConfig, extraConfig)
  )

  const { pool } = usePoolStore().subscribe()
  const poolInputBindings = computed(() => ({
    label: t('pool'),
    modelValue: pool.value?.name_label ?? '',
    readonly: true,
    required: true,
  }))

  function buildBasePayload(): BaseNewNetworkPayload {
    const payload: BaseNewNetworkPayload = {
      name: formData.name,
    }

    if (formData.description !== '') {
      payload.description = formData.description
    }

    if (typeof formData.mtu === 'number') {
      payload.mtu = formData.mtu
    }

    if (formData.nbd === 'nbd') {
      payload.nbd = true
    } else if (formData.nbd === 'insecure-nbd') {
      payload.insecureNbd = true
    }

    return payload
  }

  return {
    hasWarnings,
    buildBasePayload,
    poolInputBindings,
    useField,
    useSelect,
    validate,
    nameInputBindings: useField('name', () => ({ label: t('name'), required: true })),
    descriptionInputBindings: useField('description'),
    mtuInputBindings: useField('mtu', () => ({
      label: t('mtu'),
      info: hasPifs ? t('mtu-management-network-info') : undefined,
    })),
    nbdRadioBindings: useField('nbd'),
  }
}
