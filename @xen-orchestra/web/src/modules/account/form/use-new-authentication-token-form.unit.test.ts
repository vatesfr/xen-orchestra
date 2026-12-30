import { useNewAuthenticationTokenForm } from '@/modules/account/form/use-new-authentication-token-form.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-10T10:00:00'))
})

afterEach(() => {
  vi.useRealTimers()
})

function mountTokenForm() {
  return mountComposableWithI18n(() => useNewAuthenticationTokenForm())
}

it('starts empty', () => {
  const form = mountTokenForm()

  expect(form.descriptionInputBindings.modelValue).toBe('')
  expect(form.expirationDateInputBindings.modelValue).toBe('')
})

it('bounds the expiration date between tomorrow and 181 days from today', () => {
  expect(mountTokenForm().expirationDateInputBindings).toMatchObject({ min: '2026-03-11', max: '2026-09-07' })
})

describe('validateAndBuildPayload', () => {
  it('has no expiration when no date is chosen', async () => {
    const form = mountTokenForm()
    form.descriptionInputBindings['onUpdate:modelValue']('CI')

    expect(await form.validateAndBuildPayload()).toEqual({ description: 'CI' })
  })

  it.each(['2026-03-11', '2026-03-12', '2026-09-07'])('expires at the end of the chosen day (%s)', async date => {
    const form = mountTokenForm()
    form.descriptionInputBindings['onUpdate:modelValue']('CI')
    form.expirationDateInputBindings['onUpdate:modelValue'](date)

    const expiresIn = new Date(`${date}T23:59:59`).getTime() - new Date('2026-03-10T10:00:00').getTime()

    expect(await form.validateAndBuildPayload()).toEqual({ description: 'CI', expiresIn })
  })

  it.each(['2026-03-10', '2026-09-08'])('rejects a date out of range (%s) and reports it on its field', async date => {
    const form = mountTokenForm()
    form.expirationDateInputBindings['onUpdate:modelValue'](date)

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.expirationDateInputBindings.error).toEqual(
      toDangerMessage(form.t('form:warning:out-of-range', { min: '2026-03-11', max: '2026-09-07' }))
    )
  })
})
