import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { toArray } from '@core/utils/to-array.utils.ts'

export function mergeInputWrapperMessages(...messages: (InputWrapperMessage | undefined)[]): InputWrapperMessage {
  return messages.flatMap(message => toArray(message))
}

export function toDangerMessage(content: string) {
  return { content, accent: 'danger' as const } satisfies InputWrapperMessage
}

export function toWarningMessage(content: string) {
  return { content, accent: 'warning' as const } satisfies InputWrapperMessage
}
