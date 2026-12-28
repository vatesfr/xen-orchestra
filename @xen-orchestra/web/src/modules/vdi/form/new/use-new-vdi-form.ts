import type { NewVdiPayload, VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ONE_GB } from '@/shared/constants.ts'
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
export function useNewVdiForm(rawVm: MaybeRefOrGetter<FrontXoVm | undefined>) {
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

  const isPv = computed(() => vm.value?.virtualizationMode === DOMAIN_TYPE.PV)

  // Bootable is a setting of the VBD: a VDI attached to no VM has none
  const bootableDisabledReason = computed(() => {
    if (vm.value === undefined) {
      return t('only-available-when-attached-to-vm')
    }

    return isPv.value ? undefined : t('pv-vms-only')
  })

  function buildPayload(shared: VdiBasePayload): NewVdiPayload {
    return {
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
    bootableDisabledReason,
    validate,
    buildPayload,
  }
}
