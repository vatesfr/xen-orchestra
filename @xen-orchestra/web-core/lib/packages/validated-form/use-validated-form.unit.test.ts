import { integer, outOfRange, required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { mountComposable } from '@core-test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'

function useServerForm() {
  const formData = reactive({ name: 'web-01', port: '80', tags: ['web'] })

  const form = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({ name: { required } }),
      onBlur: () => ({ port: { integer } }),
    },
  })

  return {
    formData,
    nameField: form.useField('name'),
    portField: form.useField('port'),
    tagsField: form.useField('tags', () => ({ label: 'Tags', edited: form.isEdited('tags') })),
    ...form,
  }
}

describe('isChanged', () => {
  it('is false for a field with its initial value', () => {
    expect(useServerForm().isChanged('name')).toBe(false)
  })

  it('is true as soon as the value of the field changes', () => {
    const { formData, isChanged } = useServerForm()

    formData.name = 'web-02'

    expect(isChanged('name')).toBe(true)
  })

  it('compares the values deeply', () => {
    const { formData, isChanged } = useServerForm()

    formData.tags.push('db')

    expect(isChanged('tags')).toBe(true)

    formData.tags.pop()

    expect(isChanged('tags')).toBe(false)
  })
})

describe('isEdited', () => {
  it('is false for a changed field while it is being edited', () => {
    const { formData, isEdited } = useServerForm()

    formData.name = 'web-02'

    expect(isEdited('name')).toBe(false)
  })

  it('is true for a changed field once left', () => {
    const { formData, nameField, isEdited } = useServerForm()

    formData.name = 'web-02'
    nameField.value.onBlur()

    expect(isEdited('name')).toBe(true)
  })

  it('is false for a field left unchanged', () => {
    const { nameField, isEdited } = useServerForm()

    nameField.value.onBlur()

    expect(isEdited('name')).toBe(false)
  })

  it('is false again once the field is back to its initial value', () => {
    const { formData, nameField, isEdited } = useServerForm()

    formData.name = 'web-02'
    nameField.value.onBlur()
    formData.name = 'web-01'

    expect(isEdited('name')).toBe(false)
  })

  it('is false for a field with an error', async () => {
    const { formData, nameField, portField, isEdited } = useServerForm()

    formData.name = ''
    formData.port = '8.5'
    nameField.value.onBlur()
    portField.value.onBlur()
    await nextTick()

    expect(isEdited('name')).toBe(false)
    expect(isEdited('port')).toBe(false)
  })

  it('forgets the fields left on reset', () => {
    const { formData, nameField, reset, isEdited } = useServerForm()

    formData.name = 'web-02'
    nameField.value.onBlur()
    reset()

    expect(isEdited('name')).toBe(false)
  })

  it('reaches the field binding through its extras', () => {
    const { formData, tagsField } = useServerForm()

    formData.tags.push('db')
    tagsField.value.onBlur()

    expect(tagsField.value).toMatchObject({ edited: true, label: 'Tags' })
  })
})

describe('useField', () => {
  it('adds no edited flag to the binding by itself', () => {
    expect(useServerForm().nameField.value).not.toHaveProperty('edited')
  })
})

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
