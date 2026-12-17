import { useVmEditPrivileges, type VmEditField } from '@/modules/vm/composables/use-vm-edit-privileges.composable.ts'
import type { EditVmPayload } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { getTagChanges } from '@core/utils/tag-changes.util.ts'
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
    tags: sortTags(vm.tags),
  })

  const { useField, validate, isChanged, isEdited } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        name: { required: withMessage(required, () => t('name-required')) },
      }),
    },
  })

  const { restrictedFields } = useVmEditPrivileges(vm)

  function isRestricted(field: VmEditField) {
    return restrictedFields.value.includes(field)
  }

  function getDisabledReason(field: VmEditField) {
    return isRestricted(field) ? t('permission-required') : undefined
  }

  async function validateAndBuildPayload(): Promise<EditVmPayload | undefined> {
    const isValid = await validate()

    if (!isValid) {
      return undefined
    }

    return {
      ...(isChanged('name') && { nameLabel: formData.name }),
      ...(isChanged('description') && { nameDescription: formData.description }),
      ...(isChanged('tags') && { tagChanges: getTagChanges(vm.tags, formData.tags) }),
    }
  }

  return {
    nameInputBindings: useField('name', () => ({
      label: t('name'),
      required: true,
      edited: isEdited('name'),
      disabled: isRestricted('name'),
      disabledReason: getDisabledReason('name'),
    })),
    descriptionInputBindings: useField('description', () => ({
      label: t('description'),
      edited: isEdited('description'),
      disabled: isRestricted('description'),
      disabledReason: getDisabledReason('description'),
    })),
    tagsInputBindings: useField('tags', () => ({
      label: t('tags'),
      edited: isEdited('tags'),
      restricted: isRestricted('tags'),
      disabledReason: getDisabledReason('tags'),
    })),
    validateAndBuildPayload,
  }
}
