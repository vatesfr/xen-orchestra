import { t } from '@/test/i18n.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

type FieldMessage = Extract<InputWrapperMessage, { content: string }>

export function dangerMessage(content: string): FieldMessage {
  return { content, accent: 'danger' }
}

export function warningMessage(content: string): FieldMessage {
  return { content, accent: 'warning' }
}

export function invalidCredentialsMessage(): FieldMessage {
  return toDangerMessage(t('invalid-username-or-password'))
}

export function requiredMessage(): FieldMessage {
  return toDangerMessage(t('form:error:required'))
}
