import { integer, outOfRange, required, useFormValidation, withMessage } from '@core/packages/form-validation'
import { mountComposable } from '@core-test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'

function mountValidation({ name = 'web-01', port = 80, size = 5 } = {}) {
  const data = reactive({ name, port, size })

  const { wrapper } = mountComposable(() =>
    useFormValidation(data, {
      errors: {
        onSubmit: () => ({ name: { required: withMessage(required, 'Name is required') } }),
        onBlur: () => ({ port: { integer: withMessage(integer, 'Port is invalid') } }),
      },
      warnings: {
        onBlur: () => ({ size: { outOfRange: withMessage(outOfRange(1, 10), 'Size is unusual') } }),
      },
    })
  )

  return { data, validation: wrapper.vm }
}

type Validation = ReturnType<typeof mountValidation>['validation']

async function leaveField(validation: Validation, field: Parameters<Validation['handleBlur']>[0]) {
  validation.handleBlur(field)
  await flushPromises()
}

describe('useFormValidation', () => {
  it('shows nothing while the user is typing', async () => {
    const { data, validation } = mountValidation()

    Object.assign(data, { name: '', port: 1.5, size: 50 })
    await flushPromises()

    expect(validation.errors.name).toBeUndefined()
    expect(validation.errors.port).toBeUndefined()
    expect(validation.warnings.size).toBeUndefined()
  })

  it('shows the error and the warning of a field once left', async () => {
    const { validation } = mountValidation({ port: 1.5, size: 50 })

    await leaveField(validation, 'port')
    await leaveField(validation, 'size')

    expect(validation.errors.port).toBe('Port is invalid')
    expect(validation.warnings.size).toBe('Size is unusual')
  })

  it('shows the error of a required field left empty', async () => {
    const { validation } = mountValidation({ name: '' })

    await leaveField(validation, 'name')

    expect(validation.errors.name).toBe('Name is required')
  })

  it('shows the error of a required field never entered on validate', async () => {
    const { validation } = mountValidation({ name: '' })

    await expect(validation.validate()).resolves.toBe(false)

    expect(validation.errors.name).toBe('Name is required')
  })

  it('hides a message as soon as the value is valid, until the field is left again', async () => {
    const { data, validation } = mountValidation({ name: '' })
    await leaveField(validation, 'name')

    data.name = 'web-02'
    await flushPromises()
    expect(validation.errors.name).toBeUndefined()

    data.name = ''
    await flushPromises()
    expect(validation.errors.name).toBeUndefined()

    await leaveField(validation, 'name')
    expect(validation.errors.name).toBe('Name is required')
  })
})
