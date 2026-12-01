import type { XenApiPif } from '@/libs/xen-api/xen-api.types.ts'
import {
  type BaseNetworkFormData,
  useMtuOutOfRangeWarning,
  useNetworkFormBase,
} from '@/modules/network/form/use-network-form-base.ts'
import { useNetworkPifSelect } from '@/modules/network/form/use-network-pif-select.ts'
import type { NewNetworkPayload } from '@/modules/network/jobs/network-create.job.ts'
import { type FormValidationConfig, integer, outOfRange, required, withMessage } from '@core/packages/form-validation'
import { reactive, toRef } from 'vue'
import { useI18n } from 'vue-i18n'

const VLAN_RANGE = { min: 0, max: 4094 }

export type NewNetworkFormData = BaseNetworkFormData & {
  pifRef: XenApiPif['$ref'] | undefined
  vlan: number | undefined
}

export function useNewNetworkForm() {
  const formData = reactive<NewNetworkFormData>({
    name: '',
    description: '',
    mtu: undefined,
    nbd: 'none',
    pifRef: undefined,
    vlan: undefined,
  })

  const { t } = useI18n()

  const mtuOutOfRange = useMtuOutOfRangeWarning()

  const extraConfig: FormValidationConfig<NewNetworkFormData> = {
    errors: {
      onSubmit: () => ({
        pifRef: { required: withMessage(required, () => t('interface-required')) },
        vlan: { required: withMessage(required, () => t('vlan-required')) },
      }),
      onBlur: () => ({
        vlan: { integer },
      }),
    },
    warnings: {
      onBlur: () => ({
        mtu: { outOfRange: mtuOutOfRange },
        vlan: {
          outOfRange: withMessage(outOfRange(VLAN_RANGE.min, VLAN_RANGE.max), () =>
            t('network-create:warning:vlan-out-of-range', VLAN_RANGE)
          ),
        },
      }),
    },
  }

  const {
    buildBasePayload,
    hasWarningsOnly,
    poolInputBindings,
    useField,
    useSelect,
    validate,
    nameInputBindings,
    descriptionInputBindings,
    mtuInputBindings,
    nbdRadioBindings,
  } = useNetworkFormBase(formData, extraConfig)

  const { interfacesSelectId } = useNetworkPifSelect(toRef(formData, 'pifRef'), { value: '$ref' })

  async function validateAndBuildPayload(): Promise<NewNetworkPayload | undefined> {
    const valid = await validate()

    if (!valid || formData.pifRef === undefined) {
      return undefined
    }

    const payload: NewNetworkPayload = {
      ...buildBasePayload(),
      pifRef: formData.pifRef,
    }

    if (typeof formData.vlan === 'number') {
      payload.vlan = formData.vlan
    }

    return payload
  }

  return {
    poolInputBindings,
    nameInputBindings,
    descriptionInputBindings,
    mtuInputBindings,
    nbdRadioBindings,
    interfaceSelectBindings: useSelect(interfacesSelectId, 'pifRef', () => ({ label: t('interface') })),
    vlanInputBindings: useField('vlan', () => ({ label: t('vlan'), required: true })),
    hasWarningsOnly,
    validateAndBuildPayload,
  }
}
