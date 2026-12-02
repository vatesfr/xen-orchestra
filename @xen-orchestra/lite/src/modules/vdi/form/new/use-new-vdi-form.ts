import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { type BaseVdiFormData, useVdiFormBase } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { NewVdiPayload } from '@/modules/vdi/jobs/vdi-create.job.ts'
import { isPvVm } from '@/modules/vm/utils/vm.util.ts'
import { minValue, required, withMessage } from '@core/packages/form-validation'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, reactive, toRefs } from 'vue'
import { useI18n } from 'vue-i18n'

type NewVdiFormData = BaseVdiFormData & {
  name_label: string
  name_description: string
  sizeGi: number | undefined
  readOnly: boolean
  bootable: boolean
}

export function useNewVdiForm(rawVm: MaybeRefOrGetter<XenApiVm>) {
  const { t } = useI18n()

  const vm = toComputed(rawVm)

  const formData = reactive<NewVdiFormData>({
    sr: undefined,
    name_label: '',
    name_description: '',
    sizeGi: undefined,
    readOnly: false,
    bootable: false,
  })

  const { useField, validate, srWarning, srSelectBindings } = useVdiFormBase(formData, {
    vm,
    extraConfig: {
      errors: {
        onSubmit: () => ({
          name_label: { required: withMessage(required, () => t('name-required')) },
          sizeGi: {
            required: withMessage(required, () => t('allocated-space-required')),
            minValue: withMessage(minValue(1), () => t('form:error:minimum', { min: 1 })),
          },
        }),
      },
    },
  })

  const isPv = computed(() => isPvVm(vm.value))

  async function validateAndBuildPayload(): Promise<NewVdiPayload | undefined> {
    if (!(await validate()) || formData.sr === undefined || formData.sizeGi === undefined) {
      return undefined
    }

    return {
      vmRef: vm.value.$ref,
      SR: formData.sr,
      name_label: formData.name_label,
      name_description: formData.name_description,
      virtual_size: formData.sizeGi * 1024 ** 3,
      read_only: formData.readOnly,
      bootable: isPv.value && formData.bootable,
    }
  }

  const { name_description: description, readOnly, bootable } = toRefs(formData)

  return {
    srSelectBindings,
    srWarning,
    nameInputBindings: useField('name_label', () => ({ label: t('vdi-name'), required: true })),
    sizeInputBindings: useField('sizeGi', () => ({
      label: `${t('allocated-space')} (${t('bytes:gi')})`,
      required: true,
    })),
    description,
    readOnly,
    bootable,
    isPv,
    validateAndBuildPayload,
  }
}
