import type { DisableXoUserOtpPayload } from '@/modules/account/jobs/xo-user-otp-disable.job.ts'
import { required } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type DisableOtpFormData = {
  code: string
}

export function useDisableOtpForm() {
  const { t } = useI18n()

  const formData = reactive<DisableOtpFormData>({ code: '' })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        code: { required },
      }),
    },
  })

  async function validateAndBuildPayload(): Promise<DisableXoUserOtpPayload | undefined> {
    return (await validate()) ? { otp: formData.code } : undefined
  }

  return {
    validateAndBuildPayload,
    codeInputBindings: useField('code', () => ({ label: t('verification-code'), required: true })),
  }
}
