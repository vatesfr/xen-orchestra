import { useServerFieldError } from '@/modules/account/composables/use-server-field-error.composable.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { nextTick, ref } from 'vue'

function mountError(initialMessage?: string) {
  const value = ref('')
  const message = ref(initialMessage)
  const { wrapper } = mountComposable(() => ({ error: useServerFieldError(value, message) }))

  return { value, message, result: wrapper.vm }
}

it('has no error when the server refused nothing', () => {
  expect(mountError().result.error).toBeUndefined()
})

it('shows the error of the server', () => {
  expect(mountError('Refused').result.error).toEqual(toDangerMessage('Refused'))
})

it('hides the error once the value is edited', async () => {
  const { value, result } = mountError('Refused')

  value.value = 'edited'
  await nextTick()

  expect(result.error).toBeUndefined()
})

it('shows the same error again when the edited value is refused too', async () => {
  const { value, message, result } = mountError('Refused')
  value.value = 'edited'
  await nextTick()

  message.value = undefined
  await nextTick()
  message.value = 'Refused'
  await nextTick()

  expect(result.error).toEqual(toDangerMessage('Refused'))
})
