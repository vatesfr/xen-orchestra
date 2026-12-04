import { integer, required } from '@core/packages/form-validation'
import { useValidatedForm, type UseValidatedFormOptions } from '@core/packages/validated-form'
import { nextTick, reactive } from 'vue'

function useServerForm(options?: UseValidatedFormOptions) {
  const formData = reactive({ name: 'web-01', port: '80', tags: ['web'] })

  const form = useValidatedForm(
    formData,
    {
      errors: {
        onSubmit: () => ({ name: { required } }),
        onBlur: () => ({ port: { integer } }),
      },
    },
    options
  )

  return {
    formData,
    nameField: form.useField('name'),
    portField: form.useField('port'),
    tagsField: form.useField('tags', () => ({ label: 'Tags' })),
    ...form,
  }
}

describe('useField', () => {
  it('adds no edited flag to the fields without the option', () => {
    const { nameField } = useServerForm()

    expect(nameField.value).not.toHaveProperty('edited')
  })

  it('does not mark a changed field as edited while it is being edited', () => {
    const { formData, nameField } = useServerForm({ highlightChanges: true })

    formData.name = 'web-02'

    expect(nameField.value.edited).toBe(false)
  })

  it('marks a changed field as edited once left', () => {
    const { formData, nameField } = useServerForm({ highlightChanges: true })

    formData.name = 'web-02'
    nameField.value.onBlur()

    expect(nameField.value.edited).toBe(true)
  })

  it('does not mark a field left unchanged as edited', () => {
    const { nameField } = useServerForm({ highlightChanges: true })

    nameField.value.onBlur()

    expect(nameField.value.edited).toBe(false)
  })

  it('no longer marks a field as edited once back to its initial value', () => {
    const { formData, nameField } = useServerForm({ highlightChanges: true })

    formData.name = 'web-02'
    nameField.value.onBlur()
    formData.name = 'web-01'

    expect(nameField.value.edited).toBe(false)
  })

  it('compares the values deeply', () => {
    const { formData, tagsField } = useServerForm({ highlightChanges: true })

    formData.tags.push('db')
    tagsField.value.onBlur()

    expect(tagsField.value.edited).toBe(true)

    formData.tags.pop()

    expect(tagsField.value.edited).toBe(false)
  })

  it('keeps the extras of the field', () => {
    expect(useServerForm({ highlightChanges: true }).tagsField.value).toMatchObject({ edited: false, label: 'Tags' })
  })

  it('does not mark a field with an error as edited', async () => {
    const { formData, nameField, portField } = useServerForm({ highlightChanges: true })

    formData.name = ''
    formData.port = '8.5'
    nameField.value.onBlur()
    portField.value.onBlur()
    await nextTick()

    expect(nameField.value).toMatchObject({ edited: false, error: { accent: 'danger' } })
    expect(portField.value).toMatchObject({ edited: false, error: { accent: 'danger' } })
  })

  it('forgets the fields left on reset', () => {
    const { formData, nameField, reset } = useServerForm({ highlightChanges: true })

    formData.name = 'web-02'
    nameField.value.onBlur()
    reset()

    expect(nameField.value.edited).toBe(false)
  })
})
