import { useNetworkPoolPrefill } from '@/modules/network/form/use-network-pool-prefill.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useFormSelect } from '@core/packages/form-select'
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
import { type MaybeRefOrGetter, toRef } from 'vue'
import { useI18n } from 'vue-i18n'

export const MTU_MINIMUM = 68 // see RFC 791

export const MTU_RANGE = { min: 1280, max: 9000 }

export type NetworkNbdMode = 'none' | 'nbd' | 'insecure-nbd'

export type BaseNetworkFormData = {
  pool: FrontXoPool['id'] | undefined
  name: string
  description: string
  mtu: number | undefined
  nbd: NetworkNbdMode
}

export type BaseNetworkPayload = {
  poolId: FrontXoPool['id']
  name: string
  description?: string
  mtu?: number
  nbd?: boolean
  insecureNbd?: boolean
}

export function useNetworkFormBase<T extends BaseNetworkFormData & Record<string, unknown>>(
  _poolId: MaybeRefOrGetter<FrontXoPool['id'] | undefined>,
  formData: T,
  extraConfig?: FormValidationConfig<T>,
  { hasPifs = true }: { hasPifs?: boolean } = {}
) {
  const { t } = useI18n()

  const baseConfig: FormValidationConfig<BaseNetworkFormData> = {
    errors: {
      onSubmit: () => ({
        pool: { required: withMessage(required, () => t('pool-required')) },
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

  const { pools, useGetPoolById } = useXoPoolCollection()

  const { id: poolSelectId } = useFormSelect(pools, {
    searchable: true,
    required: true,
    model: toRef(formData, 'pool'),
    option: {
      label: 'name_label',
      value: 'id',
    },
  })

  const baseFormData: BaseNetworkFormData = formData

  useNetworkPoolPrefill(_poolId, toRef(baseFormData, 'pool'))

  const selectedPool = useGetPoolById(() => formData.pool)

  function buildBasePayload(): BaseNetworkPayload | undefined {
    if (formData.pool === undefined) {
      return undefined
    }

    return {
      poolId: formData.pool,
      name: formData.name,
      ...(formData.description !== '' && { description: formData.description }),
      ...(typeof formData.mtu === 'number' && { mtu: formData.mtu }),
      ...(formData.nbd === 'nbd' && { nbd: true }),
      ...(formData.nbd === 'insecure-nbd' && { insecureNbd: true }),
    }
  }

  return {
    useField,
    useSelect,
    validate,
    hasWarnings,
    selectedPool,
    buildBasePayload,
    poolSelectBindings: useSelect(poolSelectId, 'pool', () => ({ label: t('pool') })),
    nameInputBindings: useField('name', () => ({ label: t('name'), required: true })),
    descriptionInputBindings: useField('description', () => ({ label: t('description') })),
    mtuInputBindings: useField('mtu', () => ({
      label: t('mtu'),
      info: hasPifs ? t('mtu-management-network-info') : undefined,
    })),
    nbdRadioBindings: useField('nbd'),
  }
}
