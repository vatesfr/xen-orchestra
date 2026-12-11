import type { VdiSharedPayload } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { removeFileExtension } from '@core/utils/file-name.util.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { computed, markRaw, reactive, type Ref, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export const IMPORT_VDI_ACCEPTED_FILE_TYPE = '.raw'

type ImportVdiFileFormData = {
  file: File | undefined
}

// The fields of the File source: the RAW file to import, which names the VDI when it has no name yet
export function useImportVdiFileForm(nameLabel: Ref<string>) {
  const { t } = useI18n()

  const formData = reactive<ImportVdiFileFormData>({
    file: undefined,
  })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        file: { required: withMessage(required, () => t('file-required')) },
      }),
    },
  })

  const isFileRejected = ref(false)

  const fileField = useField('file')

  function selectFile(file: File) {
    // The `File` itself must reach the upload, not a reactive proxy of it
    formData.file = markRaw(file)
    isFileRejected.value = false

    if (nameLabel.value === '') {
      nameLabel.value = removeFileExtension(file.name)
    }
  }

  function rejectFile() {
    isFileRejected.value = true
  }

  function removeFile() {
    formData.file = undefined
  }

  function buildPayload(shared: VdiSharedPayload): ImportVdiPayload {
    return { ...shared, file: formData.file! }
  }

  const fileBindings = computed(() => ({
    label: t('file'),
    accept: IMPORT_VDI_ACCEPTED_FILE_TYPE,
    required: true,
    file: formData.file,
    error: isFileRejected.value
      ? toDangerMessage(t('only-file-types-accepted', { types: IMPORT_VDI_ACCEPTED_FILE_TYPE }))
      : fileField.value.error,
    info: t('import-may-take-a-while'),
    onSelect: selectFile,
    onReject: rejectFile,
    onRemove: removeFile,
  }))

  return {
    fileBindings,
    validate,
    buildPayload,
  }
}
