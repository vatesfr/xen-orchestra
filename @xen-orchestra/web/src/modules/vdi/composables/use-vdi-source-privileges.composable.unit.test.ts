import { useVdiSourcePrivileges } from '@/modules/vdi/composables/use-vdi-source-privileges.composable.ts'
import type { VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import {
  createEmptyVdiPrivilege,
  createVdiUploadPrivilege,
  VDI_ATTACH_PRIVILEGE,
  VDI_FORM_OTHER_SR,
  VDI_FORM_SR,
  VDI_FORM_SR_TARGET,
  VDI_FORM_VM,
} from '@/test/vdi-form-fixtures.ts'

mockXoCollections('sr')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [VDI_FORM_SR, VDI_FORM_OTHER_SR]
})

function mountSourcePrivileges(target: VdiFormTarget = { vm: VDI_FORM_VM }) {
  return mountComposable(() => useVdiSourcePrivileges(target)).wrapper.vm
}

describe('canUseSourceOnSr', () => {
  it('allows a source on the SRs the user may use it on only', () => {
    currentUserMock.logInUser([createEmptyVdiPrivilege(VDI_FORM_SR), createVdiUploadPrivilege(VDI_FORM_OTHER_SR)])

    const { canUseSourceOnSr } = mountSourcePrivileges()

    expect([
      canUseSourceOnSr(VDI_SOURCE.EMPTY, VDI_FORM_SR),
      canUseSourceOnSr(VDI_SOURCE.EMPTY, VDI_FORM_OTHER_SR),
      canUseSourceOnSr(VDI_SOURCE.FILE, VDI_FORM_SR),
      canUseSourceOnSr(VDI_SOURCE.FILE, VDI_FORM_OTHER_SR),
    ]).toEqual([true, false, false, true])
  })
})

describe('restrictedSources', () => {
  it('restricts no source for an admin', () => {
    expect(mountSourcePrivileges().restrictedSources).toEqual([])
  })

  it('restricts every source for a user without any privilege', () => {
    currentUserMock.logInUser()

    expect(mountSourcePrivileges().restrictedSources).toEqual([VDI_SOURCE.EMPTY, VDI_SOURCE.FILE])
  })

  it.each([
    ['create an empty VDI', createEmptyVdiPrivilege(), [VDI_SOURCE.FILE]],
    ['import a file', createVdiUploadPrivilege(), [VDI_SOURCE.EMPTY]],
  ])('restricts the other source for a user allowed to %s only', (_, privilege, restrictedSources) => {
    currentUserMock.logInUser([privilege])

    expect(mountSourcePrivileges().restrictedSources).toEqual(restrictedSources)
  })

  it('restricts a source allowed on the SRs of another pool only', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'vdi', action: 'create', selector: 'srId:sr-of-another-pool' }),
    ])

    expect(mountSourcePrivileges().restrictedSources).toContain(VDI_SOURCE.EMPTY)
  })

  it('restricts no source while the pool has no writable SR', () => {
    xoCollectionsMock.srs.value = []
    currentUserMock.logInUser()

    expect(mountSourcePrivileges().restrictedSources).toEqual([])
  })
})

describe('isCreateOrImportRestricted', () => {
  it('is not set for an admin', () => {
    expect(mountSourcePrivileges().isCreateOrImportRestricted).toBe(false)
  })

  it('is set for a user without any privilege', () => {
    currentUserMock.logInUser()

    expect(mountSourcePrivileges().isCreateOrImportRestricted).toBe(true)
  })

  it.each([
    ['create an empty VDI', createEmptyVdiPrivilege()],
    ['import a file', createVdiUploadPrivilege()],
  ])('is not set for a user allowed to %s and to attach it to the VM', (_, privilege) => {
    currentUserMock.logInUser([privilege, VDI_ATTACH_PRIVILEGE])

    expect(mountSourcePrivileges().isCreateOrImportRestricted).toBe(false)
  })

  it('is set for a user not allowed to attach a VDI to the VM', () => {
    currentUserMock.logInUser([createEmptyVdiPrivilege(), createVdiUploadPrivilege()])

    expect(mountSourcePrivileges().isCreateOrImportRestricted).toBe(true)
  })

  it('is set for a user allowed to attach VDIs to another VM only', () => {
    currentUserMock.logInUser([
      createEmptyVdiPrivilege(),
      createPrivilege({ resource: 'vbd', action: 'create', selector: 'VM:other-vm' }),
    ])

    expect(mountSourcePrivileges().isCreateOrImportRestricted).toBe(true)
  })

  it('is not set for an SR, whose VDI is attached to no VM', () => {
    currentUserMock.logInUser([createEmptyVdiPrivilege()])

    expect(mountSourcePrivileges(VDI_FORM_SR_TARGET).isCreateOrImportRestricted).toBe(false)
  })
})
