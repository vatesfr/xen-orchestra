import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createUser } from '@/test/create-user.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { userResourceMock } from '@/test/mock-xo-user.ts'
import type { XoUser } from '@vates/types'

const CREATOR_ID = 'user-creator' as XoUser['id']

const VM_WITH_CREATOR = createVm({ creation: { user: CREATOR_ID } })

const VM_CREATOR_CASES = [
  {
    name: 'shows the name of the user who created the VM',
    user: { id: CREATOR_ID, name: 'alice', email: 'alice@example.com' } as XoUser,
    createdBy: () => 'alice',
  },
  {
    name: 'falls back to the email of the user who created the VM',
    user: { id: CREATOR_ID, name: '', email: 'alice@example.com' } as XoUser,
    createdBy: () => 'alice@example.com',
    isEmailFallback: true,
  },
  {
    name: 'falls back to "Unknown" when the creator of the VM is not known',
    user: undefined,
    createdBy: () => t('unknown'),
  },
]

/**
 * Registers the tests of the "created by" row of a VM card, the creator read from the mocked user resource and the
 * current user from the mocked one (`mock-xo-user.ts` and `mock-xo-current-user.ts`, both reset by the test file before
 * each test). `findValues` mounts the card on the given VM and reads its rows by their label; `withEmailFallback` adds
 * the case of a creator without a name.
 */
export function itShowsVmCreator(
  findValues: (vm?: FrontXoVm) => Record<string, string>,
  { withEmailFallback = false }: { withEmailFallback?: boolean } = {}
) {
  for (const { name, user, createdBy, isEmailFallback } of VM_CREATOR_CASES) {
    if (isEmailFallback && !withEmailFallback) {
      continue
    }

    it(name, () => {
      userResourceMock.user.value = user

      expect(findValues(VM_WITH_CREATOR)).toMatchObject({ [t('created-by')]: createdBy() })
    })
  }

  it('falls back to "Unknown" when the current user cannot read the creator of the VM', () => {
    currentUserMock.setAdmin(false)
    userResourceMock.user.value = createUser({ id: CREATOR_ID, name: 'alice' })

    expect(findValues(VM_WITH_CREATOR)).toMatchObject({ [t('created-by')]: t('unknown') })
  })
}
