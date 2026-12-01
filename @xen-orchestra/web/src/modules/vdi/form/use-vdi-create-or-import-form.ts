import { useImportVdiFileForm } from '@/modules/vdi/form/import/use-import-vdi-file-form.ts'
import { useNewVdiForm } from '@/modules/vdi/form/new/use-new-vdi-form.ts'
import { type BaseVdiFormData, useVdiFormBase, type VdiSharedPayload } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { NewVdiPayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, reactive, toRef } from 'vue'
import { useI18n } from 'vue-i18n'

// The sources a VDI can be created or imported from, URL aside (not available yet)
export type VdiFormSource = typeof VDI_SOURCE.EMPTY | typeof VDI_SOURCE.FILE

export type VdiCreateOrImportPayload =
  | { source: typeof VDI_SOURCE.EMPTY; payload: NewVdiPayload }
  | { source: typeof VDI_SOURCE.FILE; payload: ImportVdiPayload }

type VdiCreateOrImportFormData = BaseVdiFormData & {
  source: VdiFormSource
  name_label: string
  name_description: string
}

// The fields every source shares, and one form per source for its own fields, each keeping its values
export function useVdiCreateOrImportForm(rawVm: MaybeRefOrGetter<FrontXoVm>) {
  const { t } = useI18n()

  const vm = toComputed(rawVm)

  const formData = reactive<VdiCreateOrImportFormData>({
    source: VDI_SOURCE.EMPTY,
    sr: undefined,
    name_label: '',
    name_description: '',
  })

  const { useField, validate, srSelectBindings } = useVdiFormBase(vm, formData, {
    errors: {
      onSubmit: () => ({
        name_label: { required: withMessage(required, () => t('name-required')) },
      }),
    },
  })

  const nameLabel = toRef(formData, 'name_label')

  const sourceForms = {
    [VDI_SOURCE.EMPTY]: useNewVdiForm(vm),
    [VDI_SOURCE.FILE]: useImportVdiFileForm(nameLabel),
  }

  const currentSourceForm = computed(() => sourceForms[formData.source])

  async function validateAndBuildPayload(): Promise<VdiCreateOrImportPayload | undefined> {
    const [isValid, isSourceValid] = await Promise.all([validate(), currentSourceForm.value.validate()])

    if (!isValid || !isSourceValid) {
      return undefined
    }

    const shared: VdiSharedPayload = {
      srId: formData.sr!,
      name_label: formData.name_label,
      vm: vm.value.id,
      ...(formData.name_description !== '' && { name_description: formData.name_description }),
    }

    if (formData.source === VDI_SOURCE.FILE) {
      return { source: VDI_SOURCE.FILE, payload: sourceForms.file.buildPayload(shared) }
    }

    return { source: VDI_SOURCE.EMPTY, payload: sourceForms.empty.buildPayload(shared) }
  }

  return {
    source: toRef(formData, 'source'),
    srSelectBindings,
    nameInputBindings: useField('name_label', () => ({ label: t('vdi-name'), required: true })),
    descriptionInputBindings: useField('name_description', () => ({ label: t('vdi-description') })),
    sourceForms,
    validateAndBuildPayload,
  }
}
