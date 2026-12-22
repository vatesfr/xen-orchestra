import type { XoProxyEditPayload } from '@/modules/proxy/jobs/xo-proxy-edit-args.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

type ProxyEditFormData = {
  name: string
  vmUuid: FrontXoVm['id'] | ''
}

export function useXoProxyEditForm(proxy: FrontXoProxy) {
  const { t } = useI18n()

  const { vms } = useXoVmCollection()

  const formData = reactive<ProxyEditFormData>({
    name: proxy.name,
    vmUuid: proxy.vmUuid ?? '',
  })

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        name: { required: withMessage(required, () => t('name-required')) },
        vmUuid: {
          requiredIf: withMessage(
            requiredIf(() => !proxy.address),
            () => t('vm-required')
          ),
        },
      }),
    },
  })

  const { id: vmSelectId } = useFormSelect('vmUuid', vms, {
    required: () => !proxy.address,
    searchable: true,
    placeholder: () => t('no-vm'),
    emptyOption: () => ({ value: '', label: t('no-vm') }),
    option: { label: 'name_label', value: 'id' },
  })

  const payload = computed(() => {
    const result: XoProxyEditPayload = {}

    if (formData.name !== proxy.name) {
      result.name = formData.name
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
    vmSelectBindings: useSelect(vmSelectId, () => ({ label: t('vm'), info: t('proxy-vm-info') })),
  }
}
