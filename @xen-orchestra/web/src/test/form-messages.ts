import { t } from '@/test/i18n.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

type FieldMessage = Extract<InputWrapperMessage, { content: string }>

// The message of a field in error, as the forms build it
export const dangerMessage = toDangerMessage

export function invalidCredentialsMessage(): FieldMessage {
  return dangerMessage(t('invalid-username-or-password'))
}

export function requiredMessage(): FieldMessage {
  return dangerMessage(t('form:error:required'))
}
