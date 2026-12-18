import { useVmEditPrivileges } from '@/modules/vm/composables/use-vm-edit-privileges.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVm } from '@/test/create-vm.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const VM = createVm()

const RENAME_PRIVILEGE = createPrivilege({ resource: 'vm', action: 'update:nameLabel', selector: `id:${VM.id}` })

const DESCRIBE_PRIVILEGE = createPrivilege({ resource: 'vm', action: 'update:nameDescription' })

const TAG_PRIVILEGE = createPrivilege({ resource: 'vm', action: 'update:tags' })

function mountEditPrivileges(vm: FrontXoVm | undefined = VM) {
  return mountComposable(() => useVmEditPrivileges(() => vm)).wrapper.vm
}

describe('restrictedFields', () => {
  it('restricts no field for an admin', () => {
    expect(mountEditPrivileges().restrictedFields).toEqual([])
  })

  it('restricts every field for a user without any privilege', () => {
    currentUserMock.logInUser()

    expect(mountEditPrivileges().restrictedFields).toEqual(['name', 'description', 'tags'])
  })

  it.each([
    ['rename the VM', RENAME_PRIVILEGE, ['description', 'tags']],
    ['describe VMs', DESCRIBE_PRIVILEGE, ['name', 'tags']],
    ['tag VMs', TAG_PRIVILEGE, ['name', 'description']],
  ])('restricts the other fields for a user allowed to %s only', (_, privilege, restrictedFields) => {
    currentUserMock.logInUser([privilege])

    expect(mountEditPrivileges().restrictedFields).toEqual(restrictedFields)
  })

  it('restricts a field the user may edit on another VM only', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'vm', action: 'update:nameLabel', selector: 'id:other-vm' }),
    ])

    expect(mountEditPrivileges().restrictedFields).toContain('name')
  })

  it('restricts no field without a VM', () => {
    currentUserMock.logInUser()

    expect(mountComposable(() => useVmEditPrivileges(undefined)).wrapper.vm.restrictedFields).toEqual([])
  })
})

describe('isEditVmRestricted', () => {
  it('is not set for an admin', () => {
    expect(mountEditPrivileges().isEditVmRestricted).toBe(false)
  })

  it('is set for a user allowed to edit no field of the VM', () => {
    currentUserMock.logInUser()

    expect(mountEditPrivileges().isEditVmRestricted).toBe(true)
  })

  it('is not set for a user allowed to edit one field of the VM', () => {
    currentUserMock.logInUser([TAG_PRIVILEGE])

    expect(mountEditPrivileges().isEditVmRestricted).toBe(false)
  })
})
