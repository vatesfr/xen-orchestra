import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useVdiMigrateForm } from '@/modules/vdi/form/migrate/use-vdi-migrate-form.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposableUnderSetup } from '@/test/mount-with-setup.ts'
import { injectOrThrow } from '@core-test/inject-or-throw.ts'

mockXoCollections('host', 'pbd', 'sr')

const POOL_ID = 'pool-1' as FrontXoPool['id']
const CURRENT_SR_ID = 'sr-current' as FrontXoSr['id']
const TARGET_SR_ID = 'sr-target' as FrontXoSr['id']
const SECOND_TARGET_SR_ID = 'sr-target-2' as FrontXoSr['id']

const srs = [
  createSr({ id: CURRENT_SR_ID, $pool: POOL_ID }),
  createSr({ id: TARGET_SR_ID, $pool: POOL_ID }),
  createSr({ id: SECOND_TARGET_SR_ID, $pool: POOL_ID }),
  createSr({ id: 'sr-iso' as FrontXoSr['id'], $pool: POOL_ID, content_type: 'iso' }),
  createSr({ id: 'sr-other-pool' as FrontXoSr['id'], $pool: 'pool-2' as FrontXoPool['id'] }),
]

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = srs
})

function mountSrSelect() {
  const { result } = mountComposableUnderSetup(
    () => useVdiMigrateForm(createVdi({ $SR: CURRENT_SR_ID, $pool: POOL_ID })),
    ({ srSelectBindings }) => ({ srSelect: injectOrThrow(srSelectBindings.value.id) })
  )

  return result.srSelect
}

describe('SR select', () => {
  it('lists the writable SRs of the pool of the VDI, its current SR excluded', () => {
    const srSelect = mountSrSelect()

    expect(srSelect.allOptions.value.map(option => option.id)).toEqual([TARGET_SR_ID, SECOND_TARGET_SR_ID])
  })

  it('restricts the SRs the user is not allowed to migrate to', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'sr', action: 'migrate-receive', selector: `id:${SECOND_TARGET_SR_ID}` }),
    ])

    const srSelect = mountSrSelect()

    const restrictionBySrId = Object.fromEntries(
      srSelect.allOptions.value.map(option => [option.id, option.properties.restricted])
    )

    expect(restrictionBySrId).toEqual({ [TARGET_SR_ID]: true, [SECOND_TARGET_SR_ID]: false })
  })
})
