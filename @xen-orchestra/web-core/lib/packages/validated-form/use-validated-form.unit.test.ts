import { outOfRange, required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { mountComposable } from '@core-test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'

function mountDiskForm({ name = '', size = 1 } = {}) {
  return mountComposable(() =>
    useValidatedForm(reactive({ name, size }), {
      errors: { onSubmit: () => ({ name: { required: withMessage(required, 'Name is required') } }) },
      warnings: { onBlur: () => ({ size: { outOfRange: withMessage(outOfRange(1, 10), 'Size is unusual') } }) },
    })
  ).wrapper
}

describe('hasErrors', () => {
  it('is false until the form is validated', () => {
    expect(mountDiskForm().vm.hasErrors).toBe(false)
  })

  it('is true once a validation displays an error', async () => {
    const wrapper = mountDiskForm()

    await wrapper.vm.validate()

    expect(wrapper.vm.hasErrors).toBe(true)
  })

  it('is false once a validation displays no error', async () => {
    const wrapper = mountDiskForm({ name: 'Disk' })

    await wrapper.vm.validate()

    expect(wrapper.vm.hasErrors).toBe(false)
  })

  it('is false again after a reset', async () => {
    const wrapper = mountDiskForm()
    await wrapper.vm.validate()

    wrapper.vm.reset()
    await flushPromises()

    expect(wrapper.vm.hasErrors).toBe(false)
  })

  it('does not count a warning', async () => {
    const wrapper = mountDiskForm({ name: 'Disk', size: 100 })

    wrapper.vm.handleBlur('size')
    await flushPromises()

    expect(wrapper.vm.hasErrors).toBe(false)
  })
})

describe('hasWarnings', () => {
  it('is false until the field is left', () => {
    expect(mountDiskForm({ size: 100 }).vm.hasWarnings).toBe(false)
  })

  it('is true once leaving the field displays a warning', async () => {
    const wrapper = mountDiskForm({ size: 100 })

    wrapper.vm.handleBlur('size')
    await flushPromises()

    expect(wrapper.vm.hasWarnings).toBe(true)
  })

  it('is false when leaving the field displays no warning', async () => {
    const wrapper = mountDiskForm({ size: 5 })

    wrapper.vm.handleBlur('size')
    await flushPromises()

    expect(wrapper.vm.hasWarnings).toBe(false)
  })

  it('is false again after a reset', async () => {
    const wrapper = mountDiskForm({ size: 100 })
    wrapper.vm.handleBlur('size')
    await flushPromises()

    wrapper.vm.reset()
    await flushPromises()

    expect(wrapper.vm.hasWarnings).toBe(false)
  })

  it('does not count an error', async () => {
    const wrapper = mountDiskForm()

    await wrapper.vm.validate()

    expect(wrapper.vm.hasWarnings).toBe(false)
  })
})
