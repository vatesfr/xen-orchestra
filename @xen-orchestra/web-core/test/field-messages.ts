import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'

type FieldMessage = Extract<InputWrapperMessage, { content: string }>

export const createFieldMessage =
  (accent: FieldMessage['accent']) =>
  (content: string): FieldMessage => ({ content, accent })

export const dangerMessage = createFieldMessage('danger')

export const warningMessage = createFieldMessage('warning')

export const successMessage = createFieldMessage('success')
