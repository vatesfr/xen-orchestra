import { useAuthenticationTokenForm } from '@/modules/account/form/use-authentication-token-form.ts'
import { createAuthenticationToken } from '@/test/create-authentication-token.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import type { XoAuthenticationToken } from '@vates/types'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-10T10:00:00'))
})

afterEach(() => {
  vi.useRealTimers()
})

function mountTokenForm(token?: XoAuthenticationToken) {
  return mountComposableWithI18n(() => useAuthenticationTokenForm(token))
}

describe('initial values', () => {
  it('are empty for a new token', () => {
    const form = mountTokenForm()

    expect(form.descriptionInputBindings.modelValue).toBe('')
    expect(form.expirationDateInputBindings.modelValue).toBe('')
  })

  it('start with the description of the edited token', () => {
    const form = mountTokenForm(createAuthenticationToken({ description: 'CI' }))

    expect(form.descriptionInputBindings.modelValue).toBe('CI')
  })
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
