import type { VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { ImportVdiFromUrlPayload } from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import { getImportVdiUrlFileName, parseImportVdiUrl } from '@/modules/vdi/utils/import-vdi-url.util.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { reactive, type Ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

type ImportVdiUrlFormData = {
  url: string
}

// The fields of the URL source: the server downloads the file at that URL
export function useImportVdiUrlForm(nameLabel: Ref<string>) {
  const { t } = useI18n()

  const formData = reactive<ImportVdiUrlFormData>({
    url: '',
  })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        url: {
          required: withMessage(required, () => t('url-required')),
          importable: withMessage(
            () => formData.url === '' || parseImportVdiUrl(formData.url) !== undefined,
            () => t('url-must-be-http-without-credentials')
          ),
        },
      }),
    },
  })

  // The name this form gave the VDI: it follows the URL while it is typed, until the user changes it
  let prefilledName = ''

  watch(
    () => formData.url,
    value => {
      const isNameFromUser = nameLabel.value !== '' && nameLabel.value !== prefilledName

      if (isNameFromUser) {
        return
      }

      const url = parseImportVdiUrl(value)

      prefilledName = url === undefined ? '' : getImportVdiUrlFileName(url)
      nameLabel.value = prefilledName
    },
    { flush: 'sync' }
  )

  function buildPayload({ srId, name_label, name_description }: VdiBasePayload): ImportVdiFromUrlPayload {
    return {
      srId,
      name_label,
      ...(name_description !== undefined && { name_description }),
      url: formData.url,
    }
  }

  return {
    urlInputBindings: useField('url', () => ({
      label: t('url'),
      required: true,
      info: t('import-from-url-info'),
    })),
    validate,
    buildPayload,
  }
}
