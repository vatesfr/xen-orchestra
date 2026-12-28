import { vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { createVm } from '@/test/create-vm.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { JobRestrictedError } from '@core/packages/job'

function mountJobPrivilegeRequirement() {
  return mountComposableWithI18n(() => useJobPrivilegeRequirement())
}

describe('requirePrivilege', () => {
  it('throws a restricted error for a user without the privilege', () => {
    currentUserMock.setAdmin(false)

    const { requirePrivilege, t } = mountJobPrivilegeRequirement()

    const requireStartPrivilege = () =>
      requirePrivilege({ resource: 'vm', action: 'start', objects: createVm(), knownFields: vmFields })

    expect(requireStartPrivilege).toThrow(new JobRestrictedError(t('permission-required')))
  })

  it('does not throw for a user with the privilege', () => {
    const { requirePrivilege } = mountJobPrivilegeRequirement()

    const requireStartPrivilege = () =>
      requirePrivilege({ resource: 'vm', action: 'start', objects: createVm(), knownFields: vmFields })

    expect(requireStartPrivilege).not.toThrow()
  })
})

describe('requireAdmin', () => {
  it('throws a restricted error for a user who is not an admin', () => {
    currentUserMock.setAdmin(false)

    const { requireAdmin, t } = mountJobPrivilegeRequirement()

    expect(requireAdmin).toThrow(new JobRestrictedError(t('permission-required')))
  })

  it('does not throw for an admin', () => {
    const { requireAdmin } = mountJobPrivilegeRequirement()

    expect(requireAdmin).not.toThrow()
  })
})
