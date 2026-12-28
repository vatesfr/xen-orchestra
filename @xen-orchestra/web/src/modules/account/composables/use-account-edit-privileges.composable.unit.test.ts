import { useAccountEditPrivileges } from '@/modules/account/composables/use-account-edit-privileges.composable.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createUser } from '@/test/create-user.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountPrivileges() {
  return mountComposable(() => useAccountEditPrivileges(createUser())).wrapper.vm
}

it('restricts nothing for an admin', () => {
  const privileges = mountPrivileges()

  expect(privileges.restrictedFields).toEqual([])
  expect(privileges.isEditAccountRestricted).toBe(false)
})

it('restricts every field, and the edition, for a user without privilege', () => {
  currentUserMock.logInUser()

  const privileges = mountPrivileges()

  expect(privileges.restrictedFields).toEqual(['username', 'firstname', 'lastname', 'email'])
  expect(privileges.isEditAccountRestricted).toBe(true)
})

it('does not restrict the edition when a single field can be updated', () => {
  currentUserMock.logInUser([createPrivilege({ resource: 'user', action: 'update:lastname' })])

  const privileges = mountPrivileges()

  expect(privileges.restrictedFields).toEqual(['username', 'firstname', 'email'])
  expect(privileges.isEditAccountRestricted).toBe(false)
})

it('reads the privilege of the email from the name of the user', () => {
  currentUserMock.logInUser([createPrivilege({ resource: 'user', action: 'update:name' })])

  expect(mountPrivileges().restrictedFields).toEqual(['username', 'firstname', 'lastname'])
})
