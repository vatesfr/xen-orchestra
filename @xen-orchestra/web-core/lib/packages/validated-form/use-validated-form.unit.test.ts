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

describe('hasWarningsOnly', () => {
  it('is false while no field has changed', () => {
    expect(mountDiskForm({ name: 'Disk', size: 100 }).vm.hasWarningsOnly).toBe(false)
  })

  it('is true when a warning is displayed without any error', async () => {
    const wrapper = mountDiskForm({ name: 'Disk', size: 100 })

    wrapper.vm.handleBlur('size')
    await flushPromises()

    expect(wrapper.vm.hasWarningsOnly).toBe(true)
  })

  it('is false when no warning is displayed', async () => {
    const wrapper = mountDiskForm({ name: 'Disk', size: 5 })

    wrapper.vm.handleBlur('size')
    await flushPromises()

    expect(wrapper.vm.hasWarningsOnly).toBe(false)
  })

  it('is false when an error is displayed along with the warning', async () => {
    const wrapper = mountDiskForm({ size: 100 })
    wrapper.vm.handleBlur('size')
    await flushPromises()
    expect(wrapper.vm.hasWarningsOnly).toBe(true)

    await wrapper.vm.validate()

    expect(wrapper.vm.hasWarningsOnly).toBe(false)
  })

  it('is false again after a reset', async () => {
    const wrapper = mountDiskForm({ name: 'Disk', size: 100 })
    wrapper.vm.handleBlur('size')
    await flushPromises()

    wrapper.vm.reset()
    await flushPromises()

    expect(wrapper.vm.hasWarningsOnly).toBe(false)
  })
})
