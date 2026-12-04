import type { EditVmPayload } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type EditVmFormData = {
  name: string
  description: string
  tags: string[]
}

export function useEditVmForm(vm: FrontXoVm) {
  const { t } = useI18n()

  const formData = reactive<EditVmFormData>({
    name: vm.name_label,
    description: vm.name_description,
    tags: [...vm.tags],
  })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        name: { required: withMessage(required, () => t('name-required')) },
      }),
    },
  })

  async function validateAndBuildPayload(): Promise<EditVmPayload | undefined> {
    const isValid = await validate()

    if (!isValid) {
      return undefined
    }

    return {
      nameLabel: formData.name,
      nameDescription: formData.description,
      tags: formData.tags,
    }
  }

  return {
    nameInputBindings: useField('name', () => ({ label: t('name'), required: true })),
    descriptionInputBindings: useField('description', () => ({ label: t('description') })),
    tagsInputBindings: useField('tags', () => ({ label: t('tags') })),
    validateAndBuildPayload,
  }
}
