import { t } from '@/test/i18n.ts'
import { dangerMessage } from '@core-test/field-messages.ts'

export function invalidCredentialsMessage() {
  return dangerMessage(t('invalid-username-or-password'))
}

export function requiredMessage() {
  return dangerMessage(t('form:error:required'))
}
