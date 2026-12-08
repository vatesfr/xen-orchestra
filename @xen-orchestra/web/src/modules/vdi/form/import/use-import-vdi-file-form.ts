import type { VdiSharedPayload } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import {
  getImportVdiFormat,
  IMPORT_VDI_ACCEPTED_FILE_TYPES,
  type ImportVdiFormat,
  isImportableQcow2,
  isImportableVhd,
} from '@/modules/vdi/utils/import-vdi-file.util.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { removeFileExtension } from '@core/utils/file-name.util.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { computed, markRaw, reactive, type Ref, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type ImportVdiFileFormData = {
  file: File | undefined
}

type RejectedImportVdiFileReason = 'extension' | 'vhd' | 'qcow2'

type ImportVdiFileCheck = {
  isImportable: (file: File) => Promise<boolean>
  rejection: RejectedImportVdiFileReason
}

// A RAW file has no header to check
const IMPORT_VDI_FILE_CHECK_BY_FORMAT: Partial<Record<ImportVdiFormat, ImportVdiFileCheck>> = {
  vhd: { isImportable: isImportableVhd, rejection: 'vhd' },
  qcow2: { isImportable: isImportableQcow2, rejection: 'qcow2' },
}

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

  // A rejected file leaves the picked one in place
  const rejectedFileReason = ref<RejectedImportVdiFileReason>()

  const fileField = useField('file')

  async function selectFile(file: File) {
    const format = getImportVdiFormat(file)
    const check = format === undefined ? undefined : IMPORT_VDI_FILE_CHECK_BY_FORMAT[format]

    if (check !== undefined && !(await check.isImportable(file))) {
      rejectedFileReason.value = check.rejection

      return
    }

    // The `File` itself must reach the upload, not a reactive proxy of it
    formData.file = markRaw(file)
    rejectedFileReason.value = undefined

    if (nameLabel.value === '') {
      nameLabel.value = removeFileExtension(file.name)
    }
  }

  function rejectFile() {
    rejectedFileReason.value = 'extension'
  }

  function removeFile() {
    formData.file = undefined
  }

  function buildPayload(shared: VdiSharedPayload): ImportVdiPayload {
    const file = formData.file!

    return { ...shared, file, format: getImportVdiFormat(file)! }
  }

  const rejectedFileMessage = computed(() => {
    switch (rejectedFileReason.value) {
      case 'extension':
        return toDangerMessage(t('only-file-types-accepted', { types: IMPORT_VDI_ACCEPTED_FILE_TYPES.join(', ') }))
      case 'vhd':
        return toDangerMessage(t('only-dynamic-or-differencing-vhd-accepted'))
      case 'qcow2':
        return toDangerMessage(t('only-valid-qcow2-accepted'))
      default:
        return undefined
    }
  })

  const fileBindings = computed(() => ({
    label: t('file'),
    accept: IMPORT_VDI_ACCEPTED_FILE_TYPES,
    required: true,
    file: formData.file,
    error: rejectedFileMessage.value ?? fileField.value.error,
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
