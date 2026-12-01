import type { VdiSharedPayload } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { NewVdiPayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ONE_GB, VDI_SOURCE } from '@/shared/constants.ts'
import { minValue, required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { DOMAIN_TYPE } from '@vates/types'
import { computed, type MaybeRefOrGetter, reactive, toRefs } from 'vue'
import { useI18n } from 'vue-i18n'

type NewVdiFormData = {
  allocatedSpace: number | undefined
  readOnly: boolean
  bootable: boolean
}

// The fields of the Empty source: an empty VDI of the allocated space
export function useNewVdiForm(rawVm: MaybeRefOrGetter<FrontXoVm>) {
  const { t } = useI18n()

  const vm = toComputed(rawVm)

  const formData = reactive<NewVdiFormData>({
    allocatedSpace: undefined,
    readOnly: false,
    bootable: false,
  })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        allocatedSpace: {
          required: withMessage(required, () => t('allocated-space-required')),
          minValue: withMessage(minValue(1), () => t('form:error:minimum', { min: 1 })),
        },
      }),
    },
  })

  const isPv = computed(() => vm.value.virtualizationMode === DOMAIN_TYPE.PV)

  function buildPayload(shared: VdiSharedPayload): NewVdiPayload {
    return {
      source: VDI_SOURCE.EMPTY,
      ...shared,
      virtual_size: formData.allocatedSpace! * ONE_GB,
      ...(formData.readOnly && { read_only: true }),
      ...(isPv.value && { bootable: formData.bootable }),
    }
  }

  const { readOnly, bootable } = toRefs(formData)

  return {
    allocatedSpaceBindings: useField('allocatedSpace', () => ({ label: t('allocated-space'), required: true })),
    readOnly,
    bootable,
    isPv,
    validate,
    buildPayload,
  }
}
