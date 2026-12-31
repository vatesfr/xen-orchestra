import { type BaseVifFormData, useVifFormBaseValidation } from '@/modules/vif/form/use-vif-form-base.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { useFormValidation } from '@core/packages/form-validation'
import { reactive } from 'vue'

function mountVifFormBaseValidation(rateLimit: number | undefined) {
  return mountComposableWithI18n(() => {
    const formData = reactive<BaseVifFormData>({ mac: '', rateLimit, allowedIps: '', txChecksumming: true })

    return useFormValidation(formData, useVifFormBaseValidation())
  })
}

describe('useVifFormBaseValidation', () => {
  it.each([undefined, 0, 100])('accepts a rate limit of %s', async rateLimit => {
    expect(await mountVifFormBaseValidation(rateLimit).validate()).toBe(true)
  })

  it.each([
    { label: 'that is not a number', rateLimit: NaN, key: 'form:error:numeric' },
    { label: 'under 0', rateLimit: -1, key: 'invalid-rate-limit' },
  ])('rejects a rate limit $label', async ({ rateLimit, key }) => {
    const validation = mountVifFormBaseValidation(rateLimit)

    expect(await validation.validate()).toBe(false)
    expect(validation.errors.rateLimit).toBe(validation.t(key))
  })
})
