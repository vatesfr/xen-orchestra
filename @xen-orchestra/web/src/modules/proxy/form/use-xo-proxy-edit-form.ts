import type { XoProxyEditPayload } from '@/modules/proxy/jobs/xo-proxy-edit-args.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

type ProxyEditFormData = {
  name: string
  address: string
  vmUuid: FrontXoVm['id'] | ''
}

export function useXoProxyEditForm(proxy: FrontXoProxy) {
  const { t } = useI18n()

  const { vms, getVmById } = useXoVmCollection()

  const formData = reactive<ProxyEditFormData>({
    name: proxy.name,
    address: proxy.address ?? '',
    vmUuid: proxy.vmUuid ?? '',
  })

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        name: { required: withMessage(required, () => t('name-required')) },
        address: {
          requiredIf: withMessage(
            requiredIf(() => formData.vmUuid === ''),
            () => t('proxy-address-or-vm-required')
          ),
        },
      }),
    },
  })

  const { id: vmSelectId } = useFormSelect('vmUuid', vms, {
    searchable: true,
    placeholder: () => t('no-vm'),
    emptyOption: () => ({ value: '', label: t('no-vm') }),
    option: { label: 'name_label', value: 'id' },
  })

  const addressInfo = computed(() => {
    if (formData.vmUuid === '') {
      return t('proxy-address-info')
    }

    const vmIpAddress = getVmById(formData.vmUuid)?.mainIpAddress

    if (vmIpAddress === undefined) {
      return t('proxy-address-info')
    }

    return t('proxy-address-info-with-ip', { ip: vmIpAddress })
  })

  const payload = computed(() => {
    const result: XoProxyEditPayload = {}

    if (formData.name !== proxy.name) {
      result.name = formData.name
    }

    const address = formData.address === '' ? undefined : formData.address

    if (address !== proxy.address) {
      result.address = address ?? null
    }

    const vmUuid = formData.vmUuid === '' ? undefined : formData.vmUuid

    if (vmUuid !== proxy.vmUuid) {
      result.vmUuid = vmUuid ?? null
    }

    return result
  })

  async function validateAndBuildPayload() {
    if (!(await validate())) {
      return undefined
    }

    return payload.value
  }

  return {
    formData,
    validateAndBuildPayload,
    nameInputBindings: useField('name', () => ({ label: t('name'), required: true })),
    addressInputBindings: useField('address', () => ({
      label: t('address'),
      placeholder: t('ip-port-placeholder'),
      info: addressInfo.value,
    })),
    vmSelectBindings: useSelect(vmSelectId, () => ({ label: t('vm'), info: t('proxy-vm-info') })),
  }
}
