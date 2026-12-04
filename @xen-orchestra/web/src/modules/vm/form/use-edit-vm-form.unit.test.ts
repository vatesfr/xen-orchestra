import { useEditVmForm } from '@/modules/vm/form/use-edit-vm-form.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'

const vm = createVm({ name_label: 'web-01', name_description: 'Web frontend', tags: ['production', 'web'] })

function mountEditVmForm(targetVm: FrontXoVm = vm) {
  return mountComposableWithI18n(() => useEditVmForm(targetVm))
}

describe('nameInputBindings', () => {
  it('is prefilled with the name of the VM', () => {
    expect(mountEditVmForm().nameInputBindings.modelValue).toBe('web-01')
  })

  it('is a required field labeled name', () => {
    const form = mountEditVmForm()

    expect(form.nameInputBindings.label).toBe(form.t('name'))
    expect(form.nameInputBindings.required).toBe(true)
  })

  it('reports the name as required once an empty name is submitted', async () => {
    const form = mountEditVmForm()

    form.nameInputBindings['onUpdate:modelValue']('')
    await form.validateAndBuildPayload()

    expect(form.nameInputBindings.error).toEqual(dangerMessage(form.t('name-required')))
  })
})

describe('descriptionInputBindings', () => {
  it('is prefilled with the description of the VM', () => {
    const form = mountEditVmForm()

    expect(form.descriptionInputBindings.modelValue).toBe('Web frontend')
    expect(form.descriptionInputBindings.label).toBe(form.t('description'))
  })
})

describe('tagsInputBindings', () => {
  it('is prefilled with the tags of the VM', () => {
    const form = mountEditVmForm()

    expect(form.tagsInputBindings.modelValue).toEqual(['production', 'web'])
    expect(form.tagsInputBindings.label).toBe(form.t('tags'))
  })

  it('does not change the tags of the VM when its tag list is changed in place', () => {
    const targetVm = createVm({ tags: ['production'] })
    const form = mountEditVmForm(targetVm)

    form.tagsInputBindings.modelValue.push('db')

    expect(targetVm.tags).toEqual(['production'])
  })
})

describe('validateAndBuildPayload', () => {
  it('builds the name, description and tags of the VM when nothing changed', async () => {
    await expect(mountEditVmForm().validateAndBuildPayload()).resolves.toEqual({
      nameLabel: 'web-01',
      nameDescription: 'Web frontend',
      tags: ['production', 'web'],
    })
  })

  it('builds the edited values', async () => {
    const form = mountEditVmForm()

    form.nameInputBindings['onUpdate:modelValue']('web-02')
    form.descriptionInputBindings['onUpdate:modelValue']('')
    form.tagsInputBindings['onUpdate:modelValue'](['production', 'nightly'])

    await expect(form.validateAndBuildPayload()).resolves.toEqual({
      nameLabel: 'web-02',
      nameDescription: '',
      tags: ['production', 'nightly'],
    })
  })

  it('builds no payload when the name is empty', async () => {
    const form = mountEditVmForm()

    form.nameInputBindings['onUpdate:modelValue']('')

    await expect(form.validateAndBuildPayload()).resolves.toBeUndefined()
  })
})
