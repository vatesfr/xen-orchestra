import { useDisableOtpForm } from '@/modules/account/form/use-disable-otp-form.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountDisableOtpForm() {
  return mountComposable(() => useDisableOtpForm()).wrapper.vm
}

describe('validateAndBuildPayload', () => {
  it('builds the payload from the code', async () => {
    const form = mountDisableOtpForm()
    form.codeInputBindings['onUpdate:modelValue']('123456')

    expect(await form.validateAndBuildPayload()).toEqual({ otp: '123456' })
  })

  it('rejects an empty code', async () => {
    const form = mountDisableOtpForm()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.codeInputBindings.error).toEqual(requiredMessage())
  })
})
