import type { NewAuthenticationTokenPayload } from '@/modules/account/jobs/xo-authentication-token-create.job.ts'
import { type Maybe, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import type { XoAuthenticationToken } from '@vates/types'
import { useDateFormat } from '@vueuse/core'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type AuthenticationTokenFormData = {
  description: string
  expirationDate: string
}

const END_OF_DAY = 'T23:59:59'

const MAX_EXPIRATION_DAYS = 181

export function useAuthenticationTokenForm(token?: XoAuthenticationToken) {
  const { t } = useI18n()

  const formData = reactive<AuthenticationTokenFormData>({
    description: token?.description ?? '',
    expirationDate: '',
  })

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)

  const minExpirationDate = useDateFormat(tomorrow, 'YYYY-MM-DD')

  const lastAllowedDay = new Date()
  lastAllowedDay.setDate(lastAllowedDay.getDate() + MAX_EXPIRATION_DAYS)

  const maxExpirationDate = useDateFormat(lastAllowedDay, 'YYYY-MM-DD')

  function isExpirationDateInRange(date: Maybe<string>) {
    return !date || (date >= minExpirationDate.value && date <= maxExpirationDate.value)
  }

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        expirationDate: {
          inRange: withMessage(isExpirationDateInRange, () =>
            t('form:warning:out-of-range', {
              min: minExpirationDate.value,
              max: maxExpirationDate.value,
            })
          ),
        },
      }),
    },
  })

  async function validateAndBuildPayload(): Promise<NewAuthenticationTokenPayload | undefined> {
    const valid = await validate()

    if (!valid) {
      return undefined
    }

    return {
      description: formData.description,
      ...(formData.expirationDate !== '' && {
        expiresIn: new Date(`${formData.expirationDate}${END_OF_DAY}`).getTime() - Date.now(),
      }),
    }
  }

  return {
    validateAndBuildPayload,
    descriptionInputBindings: useField('description', () => ({ label: t('description') })),
    expirationDateInputBindings: useField('expirationDate', () => ({
      label: t('expiration-date'),
      info: t('authentication-token-expiration-info'),
      min: minExpirationDate.value,
      max: maxExpirationDate.value,
    })),
  }
}
