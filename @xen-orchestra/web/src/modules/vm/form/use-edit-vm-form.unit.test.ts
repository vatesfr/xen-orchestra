import { useEditVmForm } from '@/modules/vm/form/use-edit-vm-form.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVm } from '@/test/create-vm.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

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

    expect(form.nameInputBindings.error).toEqual(toDangerMessage(form.t('name-required')))
  })

  it('is marked as edited once left with another value', () => {
    const form = mountEditVmForm()

    form.nameInputBindings['onUpdate:modelValue']('web-02')
    form.nameInputBindings.onBlur()

    expect(form.nameInputBindings.edited).toBe(true)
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

  it('sorts the tags of the VM', () => {
    expect(mountEditVmForm(createVm({ tags: ['web', 'db'] })).tagsInputBindings.modelValue).toEqual(['db', 'web'])
  })

  it('does not change the tags of the VM when its tag list is changed in place', () => {
    const targetVm = createVm({ tags: ['production'] })
    const form = mountEditVmForm(targetVm)

    form.tagsInputBindings.modelValue.push('db')

    expect(targetVm.tags).toEqual(['production'])
  })

  it('is not marked as edited when it holds the tags of the VM again', () => {
    const form = mountEditVmForm(createVm({ tags: ['web', 'db'] }))

    form.tagsInputBindings['onUpdate:modelValue'](['db', 'web'])
    form.tagsInputBindings.onBlur()

    expect(form.tagsInputBindings.edited).toBe(false)
  })
})

describe('for a user allowed to edit the tags only', () => {
  beforeEach(() => {
    currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'update:tags' })])
  })

  it('disables the name and the description, and tells why', () => {
    const form = mountEditVmForm()
    const restriction = { disabled: true, disabledReason: form.t('permission-required') }

    expect(form.nameInputBindings).toMatchObject(restriction)
    expect(form.descriptionInputBindings).toMatchObject(restriction)
  })

  it('leaves the tags editable, without a reason', () => {
    expect(mountEditVmForm().tagsInputBindings).toMatchObject({ restricted: false, disabledReason: undefined })
  })
})

it('restricts the tags of a user not allowed to edit them, and tells why', () => {
  currentUserMock.setAdmin(false)

  const form = mountEditVmForm()

  expect(form.tagsInputBindings).toMatchObject({ restricted: true, disabledReason: form.t('permission-required') })
})

it('disables no field of an admin', () => {
  const form = mountEditVmForm()

  expect(form.nameInputBindings).toMatchObject({ disabled: false, disabledReason: undefined })
  expect(form.descriptionInputBindings).toMatchObject({ disabled: false, disabledReason: undefined })
  expect(form.tagsInputBindings).toMatchObject({ restricted: false, disabledReason: undefined })
})

describe('validateAndBuildPayload', () => {
  it('builds an empty payload when nothing changed', async () => {
    await expect(mountEditVmForm().validateAndBuildPayload()).resolves.toEqual({})
  })

  it('builds the edited values', async () => {
    const form = mountEditVmForm()

    form.nameInputBindings['onUpdate:modelValue']('web-02')
    form.descriptionInputBindings['onUpdate:modelValue']('')
    form.tagsInputBindings['onUpdate:modelValue'](['production', 'nightly'])

    await expect(form.validateAndBuildPayload()).resolves.toEqual({
      nameLabel: 'web-02',
      nameDescription: '',
      tagChanges: { added: ['nightly'], removed: ['web'] },
    })
  })

  it('builds only the changed fields', async () => {
    const form = mountEditVmForm()

    form.tagsInputBindings['onUpdate:modelValue'](['db', 'production', 'web'])

    await expect(form.validateAndBuildPayload()).resolves.toEqual({ tagChanges: { added: ['db'], removed: [] } })
  })

  it('does not send the tags when they are the tags of the VM again', async () => {
    const form = mountEditVmForm(createVm({ tags: ['web', 'db'] }))

    form.tagsInputBindings['onUpdate:modelValue'](['db', 'web'])

    await expect(form.validateAndBuildPayload()).resolves.toEqual({})
  })

  it('builds no payload when the name is empty', async () => {
    const form = mountEditVmForm()

    form.nameInputBindings['onUpdate:modelValue']('')

    await expect(form.validateAndBuildPayload()).resolves.toBeUndefined()
  })
})
