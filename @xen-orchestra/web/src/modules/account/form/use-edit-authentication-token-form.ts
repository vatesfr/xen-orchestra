import type { EditAuthenticationTokenPayload } from '@/modules/account/jobs/xo-authentication-token-edit.job.ts'
import { useValidatedForm } from '@core/packages/validated-form'
import type { XoAuthenticationToken } from '@vates/types'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type EditAuthenticationTokenFormData = {
  description: string
}

export function useEditAuthenticationTokenForm(token: XoAuthenticationToken) {
  const { t } = useI18n()

  const formData = reactive<EditAuthenticationTokenFormData>({
    description: token.description ?? '',
  })

  const { useField } = useValidatedForm(formData, {})

  function buildPayload(): EditAuthenticationTokenPayload {
    return { description: formData.description }
  }

  return {
    buildPayload,
    descriptionInputBindings: useField('description', () => ({ label: t('description') })),
  }
}
