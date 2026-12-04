import type { EditVmPayload } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { isEqual } from 'lodash-es'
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
    // Sorted as `FormTagSelect` writes them, to compare them with the edited ones
    tags: sortTags(vm.tags),
  })

  const { useField, validate } = useValidatedForm(
    formData,
    {
      errors: {
        onSubmit: () => ({
          name: { required: withMessage(required, () => t('name-required')) },
        }),
      },
    },
    { highlightChanges: true }
  )

  async function validateAndBuildPayload(): Promise<EditVmPayload | undefined> {
    const isValid = await validate()

    if (!isValid) {
      return undefined
    }

    // Only the changed fields: the REST API requires the right to update each field sent
    return {
      ...(formData.name !== vm.name_label && { nameLabel: formData.name }),
      ...(formData.description !== vm.name_description && { nameDescription: formData.description }),
      ...(!isEqual(formData.tags, sortTags(vm.tags)) && { tags: formData.tags }),
    }
  }

  return {
    nameInputBindings: useField('name', () => ({ label: t('name'), required: true })),
    descriptionInputBindings: useField('description', () => ({ label: t('description') })),
    tagsInputBindings: useField('tags', () => ({ label: t('tags') })),
    validateAndBuildPayload,
  }
}
